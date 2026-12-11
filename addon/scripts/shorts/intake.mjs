#!/usr/bin/env node
// intake.mjs: Bestandsaufnahme eines Short-Projekts.
//
//   node scripts/shorts/intake.mjs <projekt>
//
// Liest projects/<name>/inputs/: Clips (oberste Ebene und inputs/broll/), den Auftrag (brief.md, brief.txt
// oder eine Sprachnachricht brief.m4a/.mp3/.wav), eigene Sprachaufnahmen (inputs/voice/) und Musik (inputs/music/).
// Schreibt edit/intake.json (Clip-IDs c01, c02, ...), edit/probe.json (Messwerte je Clip) und
// edit/brief_transcript.md (der Auftrag als Text). Originale werden nie veraendert.

import { transcribe } from "./transcribe.mjs";
import {
  projectRoot, editDir, listFiles, probeMedia, writeJson, writeText, readJson, VIDEO_EXT, AUDIO_EXT, zoomCap, slowmoAllowed,
  join, basename, existsSync, readFileSync, rel, r3,
} from "./lib.mjs";

const root = projectRoot(process.argv[2]);
const inputs = join(root, "inputs");
const edit = editDir(root);
if (!existsSync(inputs)) throw new Error(`inputs/ fehlt in ${rel(root)}`);

const clipFiles = [
  ...listFiles(inputs, VIDEO_EXT).filter((f) => !/^brief\./i.test(basename(f))).map((f) => ({ f, kind: "clip" })),
  ...listFiles(join(inputs, "broll"), VIDEO_EXT).map((f) => ({ f, kind: "broll" })),
];

// Bestehende IDs behalten, damit eine zweite Aufnahme nichts umnummeriert.
const before = readJson(join(edit, "intake.json"), { clips: [] });
const known = new Map(before.clips.map((c) => [c.file, c.id]));
let next = Math.max(0, ...before.clips.map((c) => Number(c.id.slice(1)) || 0)) + 1;

const probe = {};
const clips = [];
const broken = [];
for (const { f, kind } of clipFiles) {
  const file = rel(f, root);
  // Eine Datei, die sich nicht lesen laesst (zum Beispiel unvollstaendig kopiert), wird gemeldet und uebersprungen.
  let p;
  try { p = probeMedia(f); } catch { broken.push(file); continue; }
  const id = known.get(file) ?? `c${String(next++).padStart(2, "0")}`;
  if (p.kind !== "video") continue;
  probe[id] = { ...p, file };
  clips.push({
    id, file, kind, duration: p.duration, width: p.width, height: p.height, fps: p.fps,
    zoom_cap: zoomCap(p.width, p.height), slowmo_ok: slowmoAllowed(p.fps), hdr: p.hdr, has_audio: p.has_audio,
  });
}

// Auftrag finden: Text vor Sprachnachricht.
const briefText = ["brief.md", "brief.txt"].map((n) => join(root, n)).concat(["brief.md", "brief.txt"].map((n) => join(inputs, n))).find(existsSync);
const briefAudio = [root, inputs].flatMap((d) => listFiles(d, AUDIO_EXT).concat(listFiles(d, VIDEO_EXT))).find((f) => /^brief\./i.test(basename(f)));
let brief = { source: null, text: "" };
if (briefText) brief = { source: rel(briefText, root), text: readFileSync(briefText, "utf8").trim() };
else if (briefAudio) {
  const t = await transcribe(briefAudio, { cacheDir: join(edit, "transcripts") });
  brief = { source: rel(briefAudio, root), text: t.text, engine: t.engine, duration: t.words.length ? t.words.at(-1).end : 0 };
}

const voice = listFiles(join(inputs, "voice"), AUDIO_EXT).map((f) => ({ file: rel(f, root), duration: probeMedia(f).duration }));
const music = listFiles(join(inputs, "music"), AUDIO_EXT).map((f) => ({ file: rel(f, root), duration: probeMedia(f).duration }));

writeJson(join(edit, "probe.json"), probe);
writeJson(join(edit, "intake.json"), {
  project: basename(root), scanned: new Date().toISOString().slice(0, 10), clips, brief, voice, music,
  total_footage_s: r3(clips.reduce((a, c) => a + c.duration, 0)),
});
writeText(join(edit, "brief_transcript.md"), `# Auftrag (${brief.source ?? "keiner gefunden"})\n\n${brief.text || "_Kein brief.md und keine Sprachnachricht brief.* gefunden._"}\n`);

console.log(`${clips.length} Clips, ${r3(clips.reduce((a, c) => a + c.duration, 0))} s Material`);
for (const c of clips) console.log(`  ${c.id}  ${c.file}  ${c.width}x${c.height}  ${c.fps} fps  ${c.duration} s${c.hdr ? "  HDR" : ""}${c.kind === "broll" ? "  (B-Roll)" : ""}`);
console.log(`Auftrag: ${brief.source ?? "fehlt"}${brief.engine ? ` (transkribiert mit ${brief.engine})` : ""}`);
if (voice.length) console.log(`Eigene Sprachaufnahmen: ${voice.map((v) => v.file).join(", ")}`);
if (music.length) console.log(`Projektmusik: ${music.map((m) => m.file).join(", ")}`);
console.log(`-> ${rel(join(edit, "intake.json"))}, edit/brief_transcript.md`);
if (broken.length) {
  for (const b of broken) console.error(`✗ ${b} laesst sich nicht lesen und fehlt in der Liste. Die Datei ist vermutlich beschaedigt oder unvollstaendig kopiert: neu nach inputs/ legen und intake.mjs erneut ausfuehren.`);
  process.exitCode = 1;
}
