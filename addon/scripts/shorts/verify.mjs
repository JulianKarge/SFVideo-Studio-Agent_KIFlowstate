#!/usr/bin/env node
// verify.mjs: Selbstpruefung eines gerenderten Shorts, bevor es jemand sieht.
//
//   node scripts/shorts/verify.mjs <projekt> <video> [--final]
//
// Misst: Dauer = EDL plus/minus ein Frame, 1080x1920 (Vorschau 540x960), 30 fps, AAC-Ton, bei --final die
// Lautheit (Ziel aus shorts/config.json, plus/minus 1 LU) und den True Peak. Schreibt Bildstreifen um jeden
// Schnitt sowie Anfang und Ende nach edit/verify/. Diese Bilder sieht sich der Agent an (Gesicht im Bild,
// nichts verdeckt, Text lesbar, Outro sitzt). Exit-Code 1 bei Messfehlern.

import { mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { projectRoot, editDir, readJson, writeText, ffprobeJson, ffmpeg, measureLoudness, loadConfig, shotStarts, join, resolve, basename, existsSync, mkdirSync, hasFlag, fail, FPS, rel } from "./lib.mjs";

const root = projectRoot(process.argv[2]);
const video = process.argv[3] ? resolve(process.cwd(), process.argv[3]) : null;
if (!video || !existsSync(video)) fail("Aufruf: node scripts/shorts/verify.mjs <projekt> <video> [--final]");
const final = hasFlag("--final");
const edit = editDir(root);
const edl = readJson(join(edit, "edl.json"));
const cfg = loadConfig();
const d = ffprobeJson(video);
const v = d.streams.find((s) => s.codec_type === "video");
const a = d.streams.find((s) => s.codec_type === "audio");
const findings = [];
const dur = Number(d.format.duration);
if (Math.abs(dur - edl.total_duration_s) > 1.5 / FPS) findings.push(`Dauer ${dur.toFixed(3)} s, Plan ${edl.total_duration_s} s`);
const sizes = final ? ["1080x1920"] : ["1080x1920", "540x960"];
if (!v || !sizes.includes(`${v.width}x${v.height}`)) findings.push(`Bildgroesse ${v ? `${v.width}x${v.height}` : "fehlt"}, erwartet ${sizes.join(" oder ")}`);
const [n, dn] = (v?.avg_frame_rate || "0/1").split("/").map(Number);
if (Math.abs(n / (dn || 1) - FPS) > 0.05) findings.push(`${v?.avg_frame_rate} fps statt ${FPS}`);
if (!a || a.codec_name !== "aac") findings.push("keine AAC-Tonspur");
let loud = null;
if (final && a) {
  loud = measureLoudness(video);
  if (!loud || Math.abs(loud.i - cfg.loudness.target_lufs) > 1) findings.push(`Lautheit ${loud?.i} LUFS, Ziel ${cfg.loudness.target_lufs}`);
  if (loud && loud.tp > cfg.loudness.true_peak + 0.2) findings.push(`True Peak ${loud.tp} dBTP ueber ${cfg.loudness.true_peak}`);
}

// Bildstreifen: 8 Bilder je Fenster nebeneinander.
const out = join(edit, "verify");
mkdirSync(out, { recursive: true });
// Alte Bildstreifen frueherer Renders entfernen, damit nur die aktuellen im Ordner liegen.
for (const n of readdirSync(out)) if (/\.jpg$/i.test(n)) rmSync(join(out, n), { force: true });
const { starts } = shotStarts(edl);
const total = Math.min(dur, edl.total_duration_s);
const windows = [[0, Math.min(2, total)], ...starts.slice(1).map((c) => [Math.max(0, c - 1), Math.min(total, c + 1)]), [Math.max(0, total - 2), total]];
const strips = [];
for (const [s, e] of windows) {
  const tmp = mkdtempSync(join(tmpdir(), "shorts-verify-"));
  try {
    for (let k = 0; k < 8; k++) {
      const t = Math.min(e - 0.02, s + ((e - s) * k) / 7);
      ffmpeg(["-ss", t.toFixed(3), "-i", video, "-frames:v", "1", "-vf", "scale=216:384:out_range=pc,format=yuvj420p", join(tmp, `${k}.jpg`)]);
    }
    const p = join(out, `${basename(video, ".mp4")}_${s.toFixed(2)}-${e.toFixed(2)}.jpg`);
    ffmpeg(["-framerate", "1", "-i", join(tmp, "%d.jpg"), "-vf", "tile=8x1:padding=3:color=0x202020", "-frames:v", "1", p]);
    strips.push(p);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

const report = [`# Pruefbericht ${basename(video)}`, "",
  findings.length ? findings.map((f) => `- Problem: ${f}`).join("\n") : `- Messwerte ok: ${dur.toFixed(2)} s, ${v.width}x${v.height}, ${v.avg_frame_rate} fps, AAC${loud ? `, ${loud.i} LUFS, ${loud.tp} dBTP` : ""}`,
  "", "## Bildstreifen (ansehen: Gesicht im Bild, nichts verdeckt, Text lesbar, Outro sitzt)", ...strips.map((p) => `- ${rel(p, root)}`)];
writeText(join(out, "report.md"), report.join("\n") + "\n");
console.log(report.join("\n"));
process.exit(findings.length ? 1 : 0);
