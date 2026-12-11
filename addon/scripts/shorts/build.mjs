#!/usr/bin/env node
// build.mjs: baut das Short aus edit/edl.json.
//
//   node scripts/shorts/build.mjs <projekt> segments   Shots schneiden, auf 9:16 bringen, Zoom/Schwenk, Tempo -> edit/base.mp4
//   node scripts/shorts/build.mjs <projekt> mix        Stimme, Musik (unter Sprache abgesenkt), Soundeffekte -> edit/mix.m4a (-14 LUFS)
//   node scripts/shorts/build.mjs <projekt> compose    Hyperframes-Projekt in edit/composition/ (Video, Grafiken, Untertitel, Outro)
//   node scripts/shorts/build.mjs <projekt> preview    schnelle Vorschau 540x960 -> edit/preview.mp4
//   node scripts/shorts/build.mjs <projekt> final      1080x1920 -> exports/<name>_final.mp4 (+ _720p.mp4 fuers Handy)
//   node scripts/shorts/build.mjs <projekt> all        segments, mix, compose, final
//
// Bild kommt aus Hyperframes, der Ton aus dem selbst gemasterten Mix (per Stream-Kopie angelegt), damit die
// Lautheit genau stimmt. Ein Shot wird nur neu kodiert, wenn sich seine Werte oder seine Quelle geaendert haben.

import { copyFileSync, rmSync, readdirSync, statSync } from "node:fs";
import {
  projectRoot, editDir, readJson, writeJson, writeText, readFileSync, existsSync, mkdirSync, join, resolve, basename, studioRoot,
  ffmpeg, hf, measureLoudness, measureRmsPeak, loadConfig, loadTokens, FPS, W, H, frames, shotDur, shotStarts, r3, sha, rel, fail,
} from "./lib.mjs";
import { cropRect, coreRect, placeAll, PlacementError } from "./layout.mjs";
import { readTokens, tokensToCss, injectTokens } from "../build-tokens.mjs";

const root = projectRoot(process.argv[2]);
const step = process.argv[3] ?? "all";
const edit = editDir(root);
const edlPath = join(edit, "edl.json");
const cfg = loadConfig();
const GSAP = "https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js";

const X264 = ["-c:v", "libx264", "-preset", "medium", "-crf", "18", "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", String(FPS), "-g", String(FPS),
  "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"];
const EASE = { inOutCubic: "if(lt(P,0.5),4*P*P*P,1-pow(-2*P+2,3)/2)", outCubic: "1-pow(1-P,3)", linear: "P", hold: "0" };

function media(file) {
  for (const base of [root, studioRoot]) { const p = resolve(base, file); if (existsSync(p)) return p; }
  fail(`Datei nicht gefunden: ${file}`);
}

// ---------- segments ----------

const even = (v) => Math.round(v / 2) * 2;

function shotFilter(shot, p) {
  const f = shot.framing;
  const parts = [];
  let w = p.width, h = p.height;
  let [cxs, cys] = f.center_start, [cxe, cye] = f.center_end;
  if (Math.abs(w / h - 9 / 16) > 0.01) {
    // Querformat (oder anderes Seitenverhaeltnis): erst ein 9:16-Fenster um die Startmitte, dann darin zoomen.
    // Liegt die Endmitte woanders, wandert das Fenster mit, soweit der Zoom Spielraum laesst.
    const [bx, by, bw, bh] = cropRect(w, h, 1, [(cxs + cxe) / 2, (cys + cye) / 2]).map(even);
    parts.push(`crop=${bw}:${bh}:${bx}:${by}`);
    const rb = (c, o, size, full) => Math.min(1, Math.max(0, (c * full - o) / size));
    [cxs, cxe] = [rb(cxs, bx, bw, w), rb(cxe, bx, bw, w)];
    [cys, cye] = [rb(cys, by, bh, h), rb(cye, by, bh, h)];
    w = bw; h = bh;
  }
  if (p.hdr) {
    const prim = p.primaries !== "unknown" ? p.primaries : "bt2020";
    const mat = p.matrix !== "unknown" ? p.matrix : "bt2020nc";
    const rin = p.color_range === "pc" ? "full" : "limited";
    parts.push(`zscale=tin=${p.transfer}:pin=${prim}:min=${mat}:rin=${rin}:t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=limited,format=yuv420p`);
  } else if (p.color_range === "pc") {
    // Vollbereich genau einmal am Anfang umrechnen. Nach zoompan hat FFmpeg schon gewandelt, ein zweites Mal macht es dunkler.
    parts.push("scale=iw:ih:in_range=full:out_range=tv,format=yuv420p");
  }
  parts.push(`setpts=(PTS-STARTPTS)/${shot.speed}`, `fps=${FPS}`);
  if (Math.min(w, h) < 2160) parts.push("scale=iw*2:ih*2:flags=lanczos");
  const n = Math.max(frames(shotDur(shot)) - 1, 1);
  const e = (EASE[f.ease] ?? EASE.inOutCubic).replace(/P/g, `(min(on/${n},1))`);
  const z = `${f.zoom_start}+(${r3(f.zoom_end - f.zoom_start)})*(${e})`;
  const cx = `${cxs.toFixed(4)}+(${(cxe - cxs).toFixed(4)})*(${e})`;
  const cy = `${cys.toFixed(4)}+(${(cye - cys).toFixed(4)})*(${e})`;
  parts.push(`zoompan=z='${z}':x='max(0,min(iw-iw/zoom,(${cx})*iw-iw/zoom/2))':y='max(0,min(ih-ih/zoom,(${cy})*ih-ih/zoom/2))':d=1:s=${W}x${H}:fps=${FPS}`);
  parts.push("setsar=1", "format=yuv420p");
  return parts.join(",");
}

function segments(edl) {
  const probe = readJson(join(edit, "probe.json"));
  const dir = join(edit, "shots");
  mkdirSync(dir, { recursive: true });
  const names = [];
  let built = 0;
  edl.shots.forEach((s, i) => {
    const p = probe[s.source];
    if (!p) fail(`${s.id}: Clip ${s.source} fehlt in edit/probe.json (intake.mjs neu laufen lassen)`);
    const src = join(root, p.file);
    const vf = shotFilter(s, p);
    const name = `shot_${String(i + 1).padStart(2, "0")}.mp4`;
    const key = sha(JSON.stringify([s.source, s.in, s.out, s.speed, s.framing, vf, statSync(src).mtimeMs]));
    const out = join(dir, name), keyFile = join(dir, name + ".key");
    names.push(name);
    if (existsSync(out) && existsSync(keyFile) && readFileSync(keyFile, "utf8") === key) return;
    ffmpeg(["-ss", s.in.toFixed(3), "-t", ((s.out - s.in) + 0.25).toFixed(3), "-i", src, "-an", "-vf", vf, "-frames:v", String(frames(shotDur(s))), ...X264, "-movflags", "+faststart", out]);
    writeText(keyFile, key);
    built++;
  });
  writeText(join(dir, "concat.txt"), names.map((n) => `file '${n}'\n`).join(""));
  ffmpeg(["-f", "concat", "-safe", "0", "-i", join(dir, "concat.txt"), "-c", "copy", "-movflags", "+faststart", join(edit, "base.mp4")]);
  if (edl.audio?.atmo) atmo(edl, probe, dir);
  console.log(`segments: ${built} neu, ${names.length - built} aus dem Zwischenspeicher -> edit/base.mp4`);
}

// Originalton der Clips (nur wenn edl.audio.atmo = true), mit 30-ms-Blenden an jeder Schnittkante.
function atmo(edl, probe, dir) {
  const names = [];
  edl.shots.forEach((s, i) => {
    const d = frames(shotDur(s)) / FPS;
    const out = join(dir, `atmo_${String(i + 1).padStart(2, "0")}.wav`);
    const p = probe[s.source];
    const tempo = s.speed > 4 || !p.has_audio ? "volume=0" : s.speed === 1 ? "anull" : `atempo=${Math.min(2, Math.max(0.5, s.speed))}`;
    if (p.has_audio) {
      ffmpeg(["-ss", s.in.toFixed(3), "-t", (s.out - s.in).toFixed(3), "-i", join(root, p.file), "-vn", "-af", `${tempo},afade=t=in:st=0:d=0.03,afade=t=out:st=${(d - 0.03).toFixed(3)}:d=0.03,apad,atrim=0:${d.toFixed(3)}`, "-ar", "48000", "-ac", "2", out]);
    } else {
      ffmpeg(["-f", "lavfi", "-i", `anullsrc=r=48000:cl=stereo`, "-t", d.toFixed(3), out]);
    }
    names.push(basename(out));
  });
  writeText(join(dir, "atmo.txt"), names.map((n) => `file '${n}'\n`).join(""));
  ffmpeg(["-f", "concat", "-safe", "0", "-i", join(dir, "atmo.txt"), "-c", "copy", join(edit, "atmo.wav")]);
}

// ---------- mix ----------

const BED = { mix: -21, explainer: -24, music: -14 };
// Soundeffekte sind sehr unterschiedlich laut aufgenommen (die mitgelieferten sind leise). Jeder Effekt wird erst auf
// einen festen Bezugspegel gebracht (lauteste 50 ms bei -12 dBFS), darauf wirkt gain_db: -12 ist leise, aber unter
// Musik noch zu hoeren, -6 deutlich, 0 so laut wie die Musik.
const SFX_REF = -12;

function gainTo(file, target) {
  const m = measureLoudness(file);
  return m && Number.isFinite(m.i) ? target - m.i : 0;
}

function mix(edl) {
  const total = edl.total_duration_s;
  const a = edl.audio;
  const inputs = [], chains = [], buses = [];
  let k = 0;
  const add = (args) => { inputs.push(...args); return k++; };
  let voiceLabel = null;
  if (a.voice) {
    const vf = media(a.voice.file);
    const i = add(["-i", vf]);
    const g = gainTo(vf, -16) + (a.voice.gain_db ?? 0);
    chains.push(`[${i}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${g.toFixed(2)}dB,apad,atrim=0:${total.toFixed(3)},asplit=2[vo][vosc]`);
    voiceLabel = "vo";
    buses.push("[vo]");
  }
  if (a.music) {
    const mf = media(a.music.file);
    const tmp = join(edit, "music_window.wav");
    ffmpeg(["-ss", (a.music.start ?? 0).toFixed(3), "-t", (total + 0.5).toFixed(3), "-i", mf, "-ar", "48000", "-ac", "2", tmp]);
    const bed = a.voice ? BED[edl.mode] ?? -21 : BED.music;
    const g = gainTo(tmp, bed) + (a.music.gain_db ?? 0);
    const i = add(["-i", tmp]);
    let c = `[${i}:a]volume=${g.toFixed(2)}dB,afade=t=in:st=0:d=0.3,afade=t=out:st=${Math.max(0, total - 0.8).toFixed(3)}:d=0.8,atrim=0:${total.toFixed(3)}`;
    if (voiceLabel) {
      chains.push(`${c}[mus]`);
      // Musik unter der Stimme absenken (etwa 10 bis 14 dB), in Pausen wieder hoch.
      chains.push(`[mus][vosc]sidechaincompress=threshold=0.012:ratio=12:attack=20:release=380:makeup=1[musd]`);
      buses.push("[musd]");
    } else { chains.push(`${c}[mus]`); buses.push("[mus]"); }
  } else if (voiceLabel) chains.push(`[vosc]anullsink`);
  const sfxLevel = new Map();
  for (const [n, cue] of (a.sfx || []).entries()) {
    const sf = media(cue.file);
    const i = add(["-i", sf]);
    const ms = Math.round(cue.t * 1000);
    if (!sfxLevel.has(sf)) sfxLevel.set(sf, measureRmsPeak(sf));
    const norm = Number.isFinite(sfxLevel.get(sf)) ? SFX_REF - sfxLevel.get(sf) : 0;
    chains.push(`[${i}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${(norm + (cue.gain_db ?? -10)).toFixed(1)}dB,adelay=${ms}|${ms}[sfx${n}]`);
    buses.push(`[sfx${n}]`);
  }
  if (a.atmo && existsSync(join(edit, "atmo.wav"))) {
    const af = join(edit, "atmo.wav");
    const i = add(["-i", af]);
    chains.push(`[${i}:a]volume=${(gainTo(af, a.voice ? -34 : -20)).toFixed(2)}dB[atm]`);
    buses.push("[atm]");
  }
  if (!buses.length) {
    ffmpeg(["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", total.toFixed(3), "-c:a", "aac", "-b:a", "192k", join(edit, "mix.m4a")]);
    console.log("mix: kein Ton im Plan, stille Spur angelegt.");
    return;
  }
  const premix = join(edit, "premix.wav");
  const graph = `${chains.join(";")};${buses.join("")}amix=inputs=${buses.length}:normalize=0:duration=longest,atrim=0:${total.toFixed(3)}[out]`;
  ffmpeg([...inputs, "-filter_complex", graph, "-map", "[out]", "-ar", "48000", "-ac", "2", "-c:a", "pcm_f32le", premix]);
  master(premix, join(edit, "mix.m4a"));
}

// Auf Ziel-Lautheit bringen, Spitzen begrenzen (4-fach ueberabgetastet, faengt auch True Peaks), nachmessen.
function master(premix, out) {
  const target = cfg.loudness.target_lufs;
  const ceiling = Math.pow(10, (cfg.loudness.true_peak - 1) / 20);
  const tmp = out.replace(/\.m4a$/, ".master.wav");
  let gain = gainTo(premix, target);
  let m = null;
  for (let round = 0; round < 4; round++) {
    ffmpeg(["-i", premix, "-af", `volume=${gain.toFixed(3)}dB,aresample=192000,alimiter=limit=${ceiling.toFixed(4)}:attack=5:release=60:level=0,aresample=48000`, "-c:a", "pcm_f32le", tmp]);
    m = measureLoudness(tmp);
    if (!m || Math.abs(m.i - target) <= 0.3) break;
    gain += target - m.i;
  }
  ffmpeg(["-i", tmp, "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-movflags", "+faststart", out]);
  rmSync(tmp, { force: true });
  console.log(`mix: ${m ? `${m.i.toFixed(1)} LUFS, True Peak ${m.tp.toFixed(1)} dBTP` : "gemessen"} -> edit/mix.m4a`);
}

// ---------- compose ----------

function templatePath(kind) {
  const p = join(studioRoot, "library", kind, "compositions", "block.html");
  if (!existsSync(p)) fail(`Vorlage fehlt: library/${kind}/compositions/block.html`);
  return p;
}

const PARAMS_RE = /\/\*PARAMS\*\/([\s\S]*?)\/\*END\*\//;
function instantiate(kind, id, params) {
  const html = readFileSync(templatePath(kind), "utf8");
  const m = html.match(PARAMS_RE);
  if (!m) fail(`library/${kind}/compositions/block.html hat keinen /*PARAMS*/{...}/*END*/-Block`);
  // Die Standardwerte der Vorlage sind Demo-Inhalte fuer die Vorschau (Beispieltext, Beispiel-Ticks). Im Short
  // zaehlen nur die Werte aus der EDL: Texte und Listen der Vorlage werden geleert, Zahlen (Position, Dauer) bleiben.
  const blank = Object.fromEntries(Object.entries(JSON.parse(m[1])).map(([k, v]) => [k, typeof v === "string" ? "" : Array.isArray(v) ? [] : v]));
  const merged = { ...blank, ...params };
  return html.replace(PARAMS_RE, () => `/*PARAMS*/${JSON.stringify(merged)}/*END*/`).replaceAll("__ID__", id);
}

const mount = (id, start, dur, track, kind) =>
  `<div id="${id}-slot" data-composition-id="${id}" data-composition-src="compositions/${id}.html" data-start="${start.toFixed(3)}" data-duration="${dur.toFixed(3)}" data-track-index="${track}"${kind ? ` data-track-kind="${kind}"` : ""} data-width="${W}" data-height="${H}"></div>`;

function compose(edl) {
  const total = edl.total_duration_s;
  const comp = join(edit, "composition");
  // Ordner leeren statt loeschen: unter Windows haelt eine offene Vorschau den Ordner fest.
  if (existsSync(comp)) for (const n of readdirSync(comp)) rmSync(join(comp, n), { recursive: true, force: true });
  mkdirSync(join(comp, "compositions"), { recursive: true });
  mkdirSync(join(comp, "assets"), { recursive: true });
  copyFileSync(join(edit, "base.mp4"), join(comp, "assets", "base.mp4"));
  if (existsSync(join(edit, "mix.m4a"))) copyFileSync(join(edit, "mix.m4a"), join(comp, "assets", "mix.m4a"));

  const clips = readJson(join(edit, "clips.json")).clips;
  const byId = new Map(clips.map((c) => [c.id, { ...c, ...(readJson(join(edit, "probe.json"))[c.id] || {}) }]));
  const { starts } = shotStarts(edl);
  const captionsOn = !!edl.captions && edl.mode !== "music" && existsSync(join(edit, "captions.json"));
  const tokens = loadTokens();
  const hosts = [
    `<video id="base" class="clip" src="assets/base.mp4" muted playsinline data-start="0" data-duration="${total.toFixed(3)}" data-track-index="0" style="position:absolute;inset:0;width:${W}px;height:${H}px;object-fit:cover"></video>`,
  ];
  if (existsSync(join(comp, "assets", "mix.m4a"))) hosts.push(`<audio id="mix" src="assets/mix.m4a" data-start="0" data-duration="${total.toFixed(3)}" data-track-index="1" data-volume="1"></audio>`);
  let track = 2;
  const shotsIn = (a, b) => edl.shots.filter((s, i) => starts[i] < b - 0.005 && a < starts[i] + frames(shotDur(s)) / FPS - 0.005);
  // Gleiche Platzierung wie in check.mjs: der Reihe nach, zeitgleiche Grafiken weichen einander aus.
  const placed = placeAll(edl.overlays || [], (o) => shotsIn(o.start, o.end).map((s) => coreRect(s, byId.get(s.source))).filter(Boolean), captionsOn);
  for (const [k, o] of (edl.overlays || []).entries()) {
    const params = { ...(o.params || {}), dur: r3(o.end - o.start) };
    const p = placed[k];
    if (p instanceof PlacementError) fail(`${o.id}: ${p.message} (erst node scripts/shorts/check.mjs ausfuehren)`);
    if (p) Object.assign(params, { x: p.x, y: p.y, w: p.w });
    if (o.kind === "short-outro") Object.assign(params, { brand: params.brand ?? tokens.brand?.name ?? "", cta: params.cta ?? cfg.outro.cta ?? "" });
    const id = `${o.kind}-${o.id}`.replace(/[^a-z0-9-]/gi, "-");
    writeText(join(comp, "compositions", `${id}.html`), instantiate(o.kind, id, params));
    hosts.push(mount(id, o.start, o.end - o.start, track++));
  }
  if (captionsOn) {
    const cards = readJson(join(edit, "captions.json")).cards;
    writeText(join(comp, "compositions", "captions.html"), instantiate("short-captions", "captions", { cards, dur: total, y: edl.captions_y ?? 1395 }));
    hosts.push(mount("captions", 0, total, track++, "captions"));
  }
  const css = tokensToCss(readTokens(join(studioRoot, "brand", "tokens.json")));
  let html = `<!doctype html>
<html lang="${cfg.language}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=${W}, height=${H}" />
<script src="${GSAP}"></script>
<style>
  html, body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden; background: #000; }
  #main { position: relative; width: ${W}px; height: ${H}px; overflow: hidden; font-family: var(--font-body); }
  #main > div[data-composition-src] { position: absolute; inset: 0; }
</style>
</head>
<body>
<div id="main" data-composition-id="main" data-start="0" data-duration="${total.toFixed(3)}" data-width="${W}" data-height="${H}">
  ${hosts.join("\n  ")}
</div>
<script>
  window.__timelines = window.__timelines || {};
  const tl = gsap.timeline({ paused: true });
  window.__timelines["main"] = tl;
</script>
</body>
</html>
`;
  html = injectTokens(html, css);
  writeText(join(comp, "index.html"), html);
  writeJson(join(comp, "hyperframes.json"), { paths: { blocks: "compositions", assets: "assets" } });
  writeJson(join(comp, "meta.json"), { id: basename(root), name: basename(root) });
  const lint = hf(["lint"], { cwd: comp, allowFail: true });
  const out = String(lint.stdout || "") + String(lint.stderr || "");
  // Zusammenfassung lesen ("0 errors, 0 warnings" oder "1 error(s), 2 warning(s)"), Befunde einzeln zeigen.
  const m = out.match(/(\d+) errors?(?:\(s\))?, (\d+) warnings?(?:\(s\))?/);
  const errors = m ? Number(m[1]) : lint.status === 0 ? 0 : 1;
  console.log(`compose: ${(edl.overlays || []).length} Grafiken${captionsOn ? " + Untertitel" : ""} -> edit/composition/index.html`);
  console.log(m ? `lint: ${m[1]} Fehler, ${m[2]} Warnungen` : `lint: Status ${lint.status}`);
  for (const l of out.split(/\r?\n/).filter((x) => /^\s*[✗⚠]/.test(x))) console.log("  " + l.trim());
  if (errors) fail("lint meldet Fehler, erst beheben (siehe oben).");
  return errors;
}

// ---------- render ----------

function mux(video, audio, out) {
  mkdirSync(resolve(out, ".."), { recursive: true });
  ffmpeg(["-i", video, "-i", audio, "-map", "0:v:0", "-map", "1:a:0", "-c", "copy", "-shortest", "-movflags", "+faststart", out]);
  return out;
}

function render(preview) {
  const comp = join(edit, "composition");
  if (!existsSync(join(comp, "index.html"))) fail("Erst compose ausfuehren.");
  const raw = join(edit, preview ? "preview_raw.mp4" : "final_raw.mp4");
  hf(["render", ".", "--quality", preview ? "draft" : "delivery", "--output", raw], { cwd: comp });
  const mixFile = join(edit, "mix.m4a");
  if (preview) {
    const small = join(edit, "preview_video.mp4");
    ffmpeg(["-i", raw, "-an", "-vf", "scale=540:960", "-c:v", "libx264", "-crf", "23", "-pix_fmt", "yuv420p", small]);
    const out = mux(small, mixFile, join(edit, "preview.mp4"));
    console.log(`preview -> ${rel(out, root)}`);
    return out;
  }
  const name = basename(root).replace(/^\d{4}-\d{2}-\d{2}_/, "");
  const out = mux(raw, mixFile, join(root, "exports", `${name}_final.mp4`));
  ffmpeg(["-i", out, "-vf", "scale=720:1280", "-c:v", "libx264", "-crf", "23", "-preset", "fast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", join(root, "exports", `${name}_720p.mp4`)]);
  console.log(`final -> ${rel(out, root)} (+ ${name}_720p.mp4 fuers Handy)`);
  return out;
}

// ---------- main ----------

const edl = readJson(edlPath);
if (!edl.total_duration_s) fail("edl.json ist nicht geprueft: erst node scripts/shorts/check.mjs <projekt>");
const steps = step === "all" ? ["segments", "mix", "compose", "final"] : [step];
for (const s of steps) {
  if (s === "segments") segments(edl);
  else if (s === "mix") mix(edl);
  else if (s === "compose") compose(edl);
  else if (s === "preview") render(true);
  else if (s === "final") render(false);
  else fail(`Unbekannter Schritt ${s} (segments, mix, compose, preview, final, all)`);
}
