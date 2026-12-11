// lib.mjs: gemeinsame Helfer fuer die Shorts-Skripte (nur Node 22+, FFmpeg, Hyperframes).
// Keine npm-Abhaengigkeiten. Schluessel aus .env werden gelesen, aber nie ausgegeben.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve, relative, extname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const studioRoot = resolve(here, "..", "..");
export const isWin = process.platform === "win32";
export const FPS = 30;
export const W = 1080;
export const H = 1920;
export const VIDEO_EXT = new Set([".mp4", ".mov", ".m4v", ".mkv", ".webm", ".avi", ".mts"]);
export const AUDIO_EXT = new Set([".m4a", ".mp3", ".wav", ".aac", ".ogg", ".opus", ".flac", ".webm"]);

export const rel = (p, from = studioRoot) => relative(from, p).replace(/\\/g, "/");
export const r3 = (v) => Math.round(v * 1000) / 1000;
export const frames = (sec) => Math.round(sec * FPS);
export const toGrid = (sec) => Math.round(sec * FPS) / FPS;

export function fail(msg, code = 1) {
  console.error(`\n✗ ${msg}`);
  process.exit(code);
}

export function arg(name, fallback = undefined) {
  const i = process.argv.indexOf(name);
  if (i === -1) return fallback;
  return process.argv[i + 1] ?? fallback;
}
export const hasFlag = (name) => process.argv.includes(name);

export function readJson(path, fallback = undefined) {
  if (!existsSync(path)) {
    if (fallback !== undefined) return fallback;
    throw new Error(`Datei fehlt: ${rel(path)}`);
  }
  return JSON.parse(readFileSync(path, "utf8").replace(/^﻿/, ""));
}

export function writeJson(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n", "utf8");
  return path;
}

export function writeText(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, "utf8");
  return path;
}

export function sha(text) {
  return createHash("sha256").update(text).digest("hex");
}

export function fileSha(path) {
  const h = createHash("sha256");
  h.update(readFileSync(path));
  return h.digest("hex");
}

// Ein Projekt ist projects/<name>/ (Name oder Pfad). Rohmaterial liegt in inputs/, alles Erzeugte in edit/.
export function projectRoot(input) {
  if (!input) fail("Projekt fehlt. Beispiel: node scripts/shorts/intake.mjs projects/2026-11-28_dips");
  let p = resolve(process.cwd(), input);
  if (!existsSync(p)) p = join(studioRoot, "projects", input);
  if (!existsSync(p)) fail(`Projektordner nicht gefunden: ${input}`);
  return p;
}
export const editDir = (root) => join(root, "edit");

// ---------- Prozesse ----------

function quoteArg(a) {
  return /[\s"&|<>^]/.test(a) ? `"${String(a).replace(/"/g, '\\"')}"` : String(a);
}

// FFmpeg und FFprobe sind echte Programme und laufen ohne Shell. npx braucht unter Windows eine Shell.
export function run(cmd, args, { input, cwd, quiet = true, allowFail = false, shell = false, binary = false } = {}) {
  const opts = { cwd, input, maxBuffer: 1 << 30, encoding: binary ? "buffer" : "utf8" };
  let res;
  if (shell && isWin) res = spawnSync([cmd, ...args.map(quoteArg)].join(" "), { ...opts, shell: true });
  else res = spawnSync(cmd, args, { ...opts, shell });
  if (res.error) {
    if (allowFail) return res;
    throw new Error(`${cmd} konnte nicht gestartet werden: ${res.error.message}`);
  }
  if (res.status !== 0 && !allowFail) {
    const err = String(res.stderr || res.stdout || "").slice(-1500);
    throw new Error(`${cmd} ${args.slice(0, 3).join(" ")} … fehlgeschlagen (Status ${res.status}):\n${err}`);
  }
  if (!quiet && res.stdout) process.stdout.write(res.stdout);
  return res;
}

export function ffmpeg(args, opts = {}) {
  return run("ffmpeg", ["-v", "error", "-y", ...args], opts);
}

export function ffprobeJson(file) {
  const res = run("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file]);
  return JSON.parse(res.stdout);
}

export function hfVersion() {
  const pkg = readJson(join(studioRoot, "package.json"), {});
  return pkg.hyperframes?.version ?? "latest";
}

export function hf(args, { cwd, allowFail = false } = {}) {
  return run("npx", ["--yes", `hyperframes@${hfVersion()}`, ...args], { cwd, shell: true, allowFail });
}

// ---------- Medien ----------

function parseRate(r) {
  if (!r || r === "0/0") return 0;
  const [a, b] = String(r).split("/").map(Number);
  return b ? a / b : a;
}

// Liefert Breite/Hoehe nach Drehung, fps, Dauer, Farbbereich, HDR-Kennung und ob Ton dabei ist.
export function probeMedia(file) {
  const d = ffprobeJson(file);
  const v = d.streams.find((s) => s.codec_type === "video");
  const a = d.streams.find((s) => s.codec_type === "audio");
  const duration = Number(d.format?.duration ?? v?.duration ?? a?.duration ?? 0);
  if (!v) return { kind: "audio", duration: r3(duration), has_audio: !!a };
  let rot = 0;
  const sd = (v.side_data_list || []).find((x) => x.rotation !== undefined);
  if (sd) rot = Number(sd.rotation);
  else if (v.tags?.rotate) rot = Number(v.tags.rotate);
  const turned = Math.abs(rot) % 180 === 90;
  const width = turned ? v.height : v.width;
  const height = turned ? v.width : v.height;
  const transfer = v.color_transfer || "unknown";
  return {
    kind: "video",
    width,
    height,
    rotation: rot,
    fps: Math.round(parseRate(v.avg_frame_rate || v.r_frame_rate) * 1000) / 1000,
    vfr: Math.abs(parseRate(v.avg_frame_rate) - parseRate(v.r_frame_rate)) > 0.5,
    duration: r3(duration),
    codec: v.codec_name,
    pix_fmt: v.pix_fmt,
    color_range: v.color_range === "pc" || /^yuvj/.test(v.pix_fmt || "") ? "pc" : "tv",
    transfer,
    primaries: v.color_primaries || "unknown",
    matrix: v.color_space || "unknown",
    hdr: transfer === "arib-std-b67" || transfer === "smpte2084",
    has_audio: !!a,
  };
}

// Zoom-Obergrenze nach Quellaufloesung: mehr Pixel, mehr Spielraum, ohne dass es weich wird.
export function zoomCap(width, height) {
  const short = Math.min(width, height);
  if (short >= 2100) return 1.6;
  if (short >= 1400) return 1.45;
  return 1.3;
}
export const slowmoAllowed = (fps) => fps >= 59;

// Lautheit messen (EBU R128 integriert und True Peak) mit dem loudnorm-Messdurchgang von FFmpeg.
export function measureLoudness(file) {
  const res = run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", "loudnorm=print_format=json", "-f", "null", "-"], { allowFail: true });
  const text = String(res.stderr || "");
  const m = text.match(/\{[\s\S]*?"input_i"[\s\S]*?\}/);
  if (!m) return null;
  const j = JSON.parse(m[0]);
  return { i: Number(j.input_i), tp: Number(j.input_tp), lra: Number(j.input_lra) };
}

// Pegel der lautesten 50 ms einer Datei in dBFS (RMS). Damit lassen sich kurze Soundeffekte vergleichen,
// fuer die eine Lautheitsmessung nach EBU R128 zu kurz ist.
export function measureRmsPeak(file) {
  const res = run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", "astats=measure_perchannel=none", "-f", "null", "-"], { allowFail: true });
  const m = String(res.stderr || "").match(/RMS peak dB:\s*(-?[\d.]+)/);
  return m ? Number(m[1]) : NaN;
}

// Audio als Float32-Mono laden (fuer Beat-Erkennung).
export function loadMono(file, sr = 22050) {
  const res = run("ffmpeg", ["-v", "error", "-i", file, "-f", "f32le", "-ac", "1", "-ar", String(sr), "-"], { binary: true });
  const buf = res.stdout;
  return { sr, data: new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4)) };
}

export function listFiles(dir, exts) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => !n.startsWith(".") && statSync(join(dir, n)).isFile() && exts.has(extname(n).toLowerCase()))
    .sort((a, b) => a.localeCompare(b, "de", { numeric: true }))
    .map((n) => join(dir, n));
}

// ---------- Umgebung und Konfiguration ----------

// Liest .env im Studio-Stammordner. Werte bleiben im Prozess, nichts wird ausgegeben.
export function loadEnv() {
  const p = join(studioRoot, ".env");
  if (existsSync(p)) {
    for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (!m || process.env[m[1]]) continue;
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
  return process.env;
}
export const hasKey = (name) => !!(loadEnv()[name] || "").trim();

export const DEFAULT_CONFIG = {
  language: "de",
  default_format: "tutorial",
  voice: { provider: "elevenlabs", voice_id: null, voice_name: null, model_id: "eleven_multilingual_v2" },
  loudness: { target_lufs: -14, true_peak: -1 },
  captions: { max_words: 4, max_chars: 20 },
  outro: { enabled: true, cta: null, max_s: 2 },
};

export function loadConfig() {
  const user = readJson(join(studioRoot, "shorts", "config.json"), {});
  return {
    ...DEFAULT_CONFIG,
    ...user,
    voice: { ...DEFAULT_CONFIG.voice, ...(user.voice || {}) },
    loudness: { ...DEFAULT_CONFIG.loudness, ...(user.loudness || {}) },
    captions: { ...DEFAULT_CONFIG.captions, ...(user.captions || {}) },
    outro: { ...DEFAULT_CONFIG.outro, ...(user.outro || {}) },
  };
}

export function loadFormat(id) {
  const fid = id || loadConfig().default_format;
  const p = join(studioRoot, "shorts", "formats", `${fid}.json`);
  if (!existsSync(p)) fail(`Format "${fid}" fehlt (shorts/formats/${fid}.json)`);
  return readJson(p);
}

export function loadTokens() {
  return readJson(join(studioRoot, "brand", "tokens.json"));
}

// ---------- Zeitleiste ----------

export const shotDur = (s) => (s.out - s.in) / s.speed;
export function shotStarts(edl) {
  const starts = [];
  let t = 0;
  for (const s of edl.shots) {
    starts.push(t);
    t += frames(shotDur(s)) / FPS;
  }
  return { starts, total: t };
}

// ---------- Anker und Zaehler-Ticks ----------

// Grafiken und Soundeffekte koennen an einem Shot haengen statt an festen Sekunden. Dann rechnen check.mjs und
// music.mjs die Zeiten bei jedem Lauf neu aus, auch wenn sich Schnitte verschieben:
//   overlay.anchor     = { shot, offset?, dur? }  oder  { shot, offset?, end_shot?, end_offset? }   -> start, end
//   sfx.anchor         = { shot, offset? }   (shot "end" = Ende des Videos)                        -> t
//   overlay.ticks_from = { clip, rep }   -> params.ticks (Sekunden ab Start der Grafik) aus clips.json reps[rep].ticks
// Ohne anchor gelten start, end und t wie eingetragen. Rueckgabe: Hinweise { sev, id, code, msg }.
export function resolveAnchors(edl, clipsById) {
  const notes = [];
  const note = (sev, id, code, msg) => notes.push({ sev, id, code, msg });
  const { starts, total } = shotStarts(edl);
  const ends = edl.shots.map((s, i) => starts[i] + frames(shotDur(s)) / FPS);
  const at = new Map(edl.shots.map((s, i) => [s.id, i]));
  for (const o of edl.overlays || []) {
    const a = o.anchor;
    if (!a) continue;
    if (!at.has(a.shot) || (a.end_shot && !at.has(a.end_shot))) { note("Fehler", o.id, "anchor", `anchor nennt einen Shot, den es nicht gibt (${[a.shot, a.end_shot].filter(Boolean).join(", ")})`); continue; }
    const s0 = starts[at.get(a.shot)] + (a.offset ?? 0);
    const e0 = a.dur != null ? s0 + a.dur : ends[at.get(a.end_shot ?? a.shot)] + (a.end_offset ?? 0);
    o.start = r3(Math.max(0, s0));
    o.end = r3(Math.min(total, e0));
  }
  for (const c of edl.audio?.sfx || []) {
    const a = c.anchor;
    if (!a) continue;
    if (a.shot !== "end" && !at.has(a.shot)) { note("Fehler", null, "anchor", `Soundeffekt: anchor nennt Shot ${a.shot}, den es nicht gibt`); continue; }
    c.t = r3(Math.max(0, (a.shot === "end" ? total : starts[at.get(a.shot)]) + (a.offset ?? 0)));
  }
  for (const o of edl.overlays || []) {
    const tf = o.ticks_from;
    if (!tf) continue;
    o.params ??= {};
    const clip = clipsById.get(tf.clip);
    const rep = clip?.reps?.[tf.rep ?? 0];
    if (!rep || !Array.isArray(rep.ticks) || !rep.ticks.length) {
      o.params.ticks = [];
      note("Warnung", o.id, "ticks_from", `clips.json hat fuer ${tf.clip} keine ticks in reps[${tf.rep ?? 0}]: der Zaehler zeigt nur die Zahl, er zaehlt nicht mit`);
      continue;
    }
    // Shots dieses Clips, die unter der Grafik liegen.
    const under = edl.shots.map((s, i) => ({ s, i })).filter(({ s, i }) => s.source === tf.clip && starts[i] < o.end - 0.005 && o.start < ends[i] - 0.005);
    const inShot = (src) => under.find(({ s }) => s.in - 1e-6 <= src && src < s.out);
    const ticks = [];
    for (const src of rep.ticks) {
      const hit = inShot(src);
      const t = hit ? starts[hit.i] + (src - hit.s.in) / hit.s.speed - o.start : NaN;
      if (t >= 0 && t <= o.end - o.start) ticks.push(r3(t));
    }
    o.params.ticks = ticks;
    if (ticks.length < rep.ticks.length) note("Warnung", o.id, "ticks_cut", `${rep.ticks.length - ticks.length} von ${rep.ticks.length} Wiederholungen aus clips.json liegen nicht in den Shots unter dem Zaehler: er zaehlt bis ${ticks.length}`);
    // Wiederholungen im Bild, die dieser Zaehler nicht mitzaehlt (stehen in einem anderen reps-Eintrag des Clips).
    const extra = (clip.reps || []).flatMap((r, k) => (k === (tf.rep ?? 0) ? [] : r.ticks || [])).filter((src) => inShot(src));
    if (extra.length) note("Warnung", o.id, "ticks_extra", `im Bild laufen ${extra.length} weitere Wiederholungen (bei ${extra.map((x) => `${x} s`).join(", ")} im Clip), die der Zaehler nicht mitzaehlt: Shot kuerzen oder mitzaehlen`);
  }
  return notes;
}

export { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, join, dirname, resolve, basename, extname };
