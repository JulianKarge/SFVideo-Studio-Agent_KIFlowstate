#!/usr/bin/env node
// music.mjs: Beat-Raster eines Musikstuecks und Schnitte auf den Beat legen.
//
//   node scripts/shorts/music.mjs analyze <track>                  BPM, Beats, Verlaessigkeit ausgeben
//   node scripts/shorts/music.mjs <projekt> [--track <datei>] [--max-shift 0.25] [--no-snap] [--rewindow]
//
// Projektmodus: nimmt edl.audio.music.file (oder --track), sucht das lauteste Fenster in Videolaenge, das
// auf einem Taktanfang beginnt, und verschiebt jeden Schnitt auf den naechsten Beat (hoechstens --max-shift
// Sekunden, nur wenn der Shot dafuer genug Material im nutzbaren Fenster hat). Danach liegen alle Schnitte
// auf dem 30-fps-Raster. Grafiken und Soundeffekte wandern mit: mit anchor werden sie neu ausgerechnet, ohne
// anchor bleiben sie an ihrem Schnitt oder an ihrer Stelle im Shot (Aufbau in shorts/README.md).
// Die Musikstelle wird beim ersten Lauf gewaehlt und dann gesperrt (edl.audio.music.locked): eine spaetere
// Korrektur am Schnitt tauscht die Musik unter dem Video nicht aus. Neu waehlen: --rewindow oder anderer Track.
// Schreibt edl.json und edit/beats.json. Musik wird nie heruntergeladen: sie kommt aus resources/music/ oder inputs/music/.

import { projectRoot, editDir, readJson, writeJson, loadMono, fileSha, fail, arg, hasFlag, join, existsSync, resolve, studioRoot, FPS, frames, shotDur, r3, rel, toGrid, resolveAnchors } from "./lib.mjs";

// ---------- Analyse ----------

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

const ANALYZER = 2; // bei Aenderungen an der Erkennung erhoehen, damit alte Zwischenspeicher neu gerechnet werden

export function analyze(track) {
  const { sr, data } = loadMono(track, 22050);
  const N = 1024, HOP = 128;
  const win = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const nFrames = Math.max(0, Math.floor((data.length - N) / HOP));
  const onset = new Float32Array(nFrames);
  let prev = new Float32Array(N / 2);
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let f = 0; f < nFrames; f++) {
    for (let i = 0; i < N; i++) { re[i] = data[f * HOP + i] * win[i]; im[i] = 0; }
    fft(re, im);
    let flux = 0;
    const mag = new Float32Array(N / 2);
    for (let k = 1; k < N / 2; k++) {
      mag[k] = Math.log1p(10 * Math.hypot(re[k], im[k]));
      const d = mag[k] - prev[k];
      if (d > 0) flux += d;
    }
    onset[f] = flux;
    prev = mag;
  }
  // Mittelwert abziehen, damit das Raster den Puls sieht und nicht die Lautstaerke.
  const mean = onset.reduce((a, b) => a + b, 0) / (onset.length || 1);
  const env = onset.map((v) => Math.max(0, v - mean));
  const fps = sr / HOP;
  // Tempo und Phase zusammen suchen: fuer jedes Tempo (0,05 BPM fein) das Raster, das im Mittel die meiste
  // Onset-Energie trifft. Ein konstantes Raster ueber den ganzen Track verhindert Drift. Leichte Vorliebe fuer
  // 90 bis 150 BPM, damit halbes oder doppeltes Tempo nicht gewinnt.
  const gridScore = (period, phase) => { let s = 0, n = 0; for (let t = phase; t < env.length; t += period) { s += env[Math.round(t)] ?? 0; n++; } return n ? s / n : 0; };
  const bestPhase = (period, step) => { let bp = 0, bs = -1; for (let p = 0; p < period; p += step) { const v = gridScore(period, p); if (v > bs) { bs = v; bp = p; } } return [bp, bs]; };
  const scores = [];
  let best = { score: -1 };
  for (let b = 70; b <= 180.001; b += 0.05) {
    const period = (60 / b) * fps;
    const [ph, sc] = bestPhase(period, 1);
    const w = Math.exp(-0.5 * Math.pow(Math.log2(b / 120) / 0.7, 2));
    scores.push(sc);
    if (sc * w > best.score) best = { score: sc * w, raw: sc, bpm: b, period, phase: ph };
  }
  const period = best.period;
  const phase = bestPhase(period, 0.25)[0];
  const sorted = scores.slice().sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] || 1e-9;
  // Verlaesslichkeit: wie deutlich das beste Raster ueber typischen Rastern liegt (Faktor 1 = Zufall, 2,5+ = klarer Beat).
  const confidence = Math.max(0, Math.min(1, (best.raw / median - 1) / 1.5));
  const bpm = (60 * fps) / period;
  const beats = [];
  for (let t = phase; t < env.length; t += period) if (t >= 0) beats.push(r3((t * HOP + N / 2) / sr));
  const near = (b) => { const c = Math.round(((b * sr) - N / 2) / HOP); let m = 0; for (let i = c - 3; i <= c + 3; i++) m = Math.max(m, env[i] ?? 0); return m; };
  // Taktanfang: von vier moeglichen Beats den mit der meisten Energie.
  let down = 0, downScore = -1;
  for (let k = 0; k < 4; k++) {
    let s = 0;
    for (let i = k; i < beats.length; i += 4) s += near(beats[i]);
    if (s > downScore) { downScore = s; down = k; }
  }
  const rms = [];
  for (let i = 0; i < data.length; i += sr) {
    let s = 0; const end = Math.min(data.length, i + sr);
    for (let j = i; j < end; j++) s += data[j] * data[j];
    rms.push(r3(Math.sqrt(s / Math.max(1, end - i)) * 1000) / 1000);
  }
  return {
    analyzer: ANALYZER, track: rel(track), sha256: fileSha(track), bpm: Math.round(bpm * 10) / 10, confidence: r3(confidence),
    beats, downbeats: beats.filter((_, i) => i % 4 === down), rms_per_s: rms, duration: r3(data.length / sr),
  };
}

export function bestWindow(b, length) {
  const starts = b.downbeats.filter((d) => d + length <= b.duration);
  const cands = starts.length ? starts : [0];
  const score = (s) => { const seg = b.rms_per_s.slice(Math.floor(s), Math.ceil(s + length)); return seg.reduce((x, y) => x + y, 0) / (seg.length || 1); };
  return cands.reduce((best, s) => (score(s) > score(best) + 1e-6 ? s : best), cands[0]);
}

// ---------- Projektmodus ----------

function resolveMedia(root, file) {
  for (const base of [root, studioRoot]) { const p = resolve(base, file); if (existsSync(p)) return p; }
  return null;
}

if (process.argv[2] === "analyze") {
  const t = process.argv[3];
  if (!t || !existsSync(t)) fail("Aufruf: node scripts/shorts/music.mjs analyze <track>");
  const b = analyze(t);
  console.log(`${b.track}: ${b.bpm} BPM, Verlaesslichkeit ${b.confidence}, ${b.beats.length} Beats, ${b.duration} s`);
  process.exit(0);
}

const root = projectRoot(process.argv[2]);
const edit = editDir(root);
const edlPath = join(edit, "edl.json");
const edl = readJson(edlPath);
const clips = new Map(readJson(join(edit, "clips.json")).clips.map((c) => [c.id, c]));
const trackArg = arg("--track");
if (trackArg) edl.audio.music = { file: trackArg.replace(/\\/g, "/"), start: 0, gain_db: 0 };
if (!edl.audio?.music) fail("Keine Musik in edl.audio.music. Track aus resources/music/ eintragen oder --track angeben.");
const track = resolveMedia(root, edl.audio.music.file);
if (!track) fail(`Musik nicht gefunden: ${edl.audio.music.file}`);

const cachePath = join(edit, "beats.json");
let beats = readJson(cachePath, null);
const sha = fileSha(track);
// Anderer Track als beim letzten Lauf: neu messen und die Musikstelle neu waehlen.
const trackChanged = !!beats && beats.sha256 !== sha;
if (!beats || trackChanged || beats.analyzer !== ANALYZER) { beats = analyze(track); writeJson(cachePath, beats); }
const total = edl.shots.reduce((a, s) => a + frames(shotDur(s)) / FPS, 0);
const music = edl.audio.music;
const fits = Number.isFinite(music.start) && music.start + total <= beats.duration + 0.01;
const keep = music.locked && !trackChanged && !hasFlag("--rewindow") && fits;
if (music.locked && !keep && !trackChanged && !hasFlag("--rewindow")) console.log("Hinweis: die gesperrte Musikstelle reicht nicht mehr bis zum Ende des Videos, sie wird neu gewaehlt.");
const start = keep ? music.start : bestWindow(beats, total + 1);
music.start = r3(start);
music.locked = true;
console.log(`${rel(track)}: ${beats.bpm} BPM, Verlaesslichkeit ${beats.confidence}. ${keep ? `Musikstelle bleibt bei ${start.toFixed(2)} s (gesperrt, neu waehlen mit --rewindow).` : `Fenster ab ${start.toFixed(2)} s (ab jetzt gesperrt).`}`);

let grid = beats.beats.map((b) => b - start).filter((b) => b > 0);
if (beats.confidence < 0.4) {
  const step = 60 / beats.bpm;
  grid = []; for (let t = step; t < total + 2; t += step) grid.push(t);
  console.log("Hinweis: unsicherer Beat, Schnitte laufen auf einem gleichmaessigen BPM-Raster.");
}

if (!hasFlag("--no-snap")) {
  const maxShift = Number(arg("--max-shift", "0.25"));
  const oldStarts = [];
  let t = 0;
  for (const s of edl.shots) { oldStarts.push(t); t += frames(shotDur(s)) / FPS; }
  const oldCuts = [...oldStarts, t];
  let moved = 0;
  let acc = 0;
  for (let i = 0; i < edl.shots.length - 1; i++) {
    const s = edl.shots[i];
    const cut = acc + frames(shotDur(s)) / FPS;
    const near = grid.reduce((b, g) => (Math.abs(g - cut) < Math.abs(b - cut) ? g : b), Infinity);
    const delta = near - cut;
    if (Math.abs(delta) <= maxShift && Math.abs(delta) > 0.5 / FPS) {
      const newOut = s.out + delta * s.speed;
      const c = clips.get(s.source);
      const win = (c?.windows || []).find((w) => w.in - 0.05 <= s.in && s.out <= w.out + 0.05);
      const limit = win ? win.out + 0.05 : c?.duration ?? Infinity;
      const minLen = 0.5;
      if (newOut <= limit && (newOut - s.in) / s.speed >= minLen) { s.out = r3(newOut); moved++; }
    }
    s.out = r3(s.in + (frames(shotDur(s)) / FPS) * s.speed);
    acc += frames(shotDur(s)) / FPS;
  }
  const last = edl.shots.at(-1);
  last.out = r3(last.in + (frames(shotDur(last)) / FPS) * last.speed);
  // Grafiken und Soundeffekte ohne anchor mitnehmen. Verglichen wird mit einem halben Frame Spielraum: Zeiten in
  // der EDL haben drei Nachkommastellen (9.933), Schnitte liegen exakt auf dem 30-fps-Raster (9.9333...).
  const newStarts = [];
  t = 0;
  for (const s of edl.shots) { newStarts.push(t); t += frames(shotDur(s)) / FPS; }
  const newCuts = [...newStarts, t];
  const HALF = 0.5 / FPS;
  const cutOf = (x) => oldCuts.findIndex((c) => Math.abs(c - x) <= HALF);
  const shotOf = (x) => { for (let i = oldStarts.length - 1; i >= 0; i--) if (x >= oldStarts[i] - HALF) return i; return 0; };
  // Lag eine Zeit auf einem Schnitt, liegt sie danach wieder genau auf diesem Schnitt. Sonst behaelt sie ihren
  // Abstand zum Anfang ihres Shots und rastet auf das Frame-Raster ein.
  const move = (x) => { const k = cutOf(x); return r3(k >= 0 ? newCuts[k] : toGrid(x + (newStarts[shotOf(x)] - oldStarts[shotOf(x)]))); };
  for (const o of edl.overlays || []) {
    if (o.anchor) continue;
    const d = o.end - o.start;
    const i0 = shotOf(o.start), oneShot = o.end <= oldCuts[i0 + 1] + HALF;
    const endOnCut = cutOf(o.end);
    o.start = move(o.start);
    if (o.kind === "short-outro") o.end = r3(t);
    else if (endOnCut >= 0) o.end = r3(newCuts[endOnCut]);
    // Eine Grafik, die ganz in einem Shot lag, ragt auch nach dem Verschieben nicht in den naechsten.
    else o.end = r3(Math.min(t, o.start + d, oneShot ? newCuts[i0 + 1] : Infinity));
  }
  for (const c of edl.audio.sfx || []) if (!c.anchor) c.t = move(c.t);
  edl.total_duration_s = r3(t);
  console.log(`${moved} Schnitte auf den Beat gelegt. Neue Laenge ${t.toFixed(2)} s.`);
}
// Grafiken und Soundeffekte mit anchor neu ausrechnen, Zaehler-Ticks aus clips.json umrechnen.
for (const n of resolveAnchors(edl, clips)) console.log(`${n.sev === "Fehler" ? "✗" : "!"} ${n.sev}${n.id ? ` ${n.id}` : ""} [${n.code}]: ${n.msg}`);
writeJson(edlPath, edl);
