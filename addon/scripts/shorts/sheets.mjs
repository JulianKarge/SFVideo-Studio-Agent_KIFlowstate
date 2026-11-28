#!/usr/bin/env node
// sheets.mjs: Kontaktboegen, damit der Agent das Material ansieht statt es zu raten.
//
//   node scripts/shorts/sheets.mjs <projekt>                          alle Clips, etwa ein Bild pro Sekunde
//   node scripts/shorts/sheets.mjs <projekt> --clip c03 --from 2 --to 6 --fps 8   dichter Bogen fuer Wiederholungen
//
// Jede Kachel traegt ihre Quellzeit in Sekunden. Ergebnis: edit/contact_sheets/<id>.jpg (bei langen Clips
// zusaetzlich <id>_p2.jpg ...). Liest edit/probe.json aus intake.mjs.

import { mkdtempSync, rmSync, existsSync as ex } from "node:fs";
import { tmpdir } from "node:os";
import { projectRoot, editDir, readJson, ffmpeg, arg, join, rel, r3, isWin, mkdirSync } from "./lib.mjs";

const COLS = 6, ROWS = 4, PER = COLS * ROWS;
const root = projectRoot(process.argv[2]);
const edit = editDir(root);
const probe = readJson(join(edit, "probe.json"));
const outDir = join(edit, "contact_sheets");
mkdirSync(outDir, { recursive: true });

const FONT_CANDIDATES = isWin
  ? ["C:/Windows/Fonts/arialbd.ttf", "C:/Windows/Fonts/arial.ttf", "C:/Windows/Fonts/segoeui.ttf"]
  : ["/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/Library/Fonts/Arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf"];
const font = FONT_CANDIDATES.find(ex);
const fontArg = font ? `fontfile='${font.replace(/:/g, "\\:")}':` : "";

function tileSize(w, h, long) {
  const s = long / Math.max(w, h);
  return [Math.round((w * s) / 2) * 2, Math.round((h * s) / 2) * 2];
}

function sheet(id, times, name, longSide) {
  const p = probe[id];
  const [tw, th] = tileSize(p.width, p.height, longSide);
  const tmp = mkdtempSync(join(tmpdir(), "shorts-sheet-"));
  try {
    times.forEach((t, i) => {
      const label = `drawtext=${fontArg}text='${t.toFixed(2)} s':x=8:y=8:fontsize=${Math.round(th / 14)}:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=6`;
      ffmpeg(["-ss", t.toFixed(3), "-i", join(root, p.file), "-frames:v", "1", "-vf", `scale=${tw}:${th}:out_range=pc,format=yuvj420p,${label}`, "-q:v", "3", join(tmp, `${String(i).padStart(4, "0")}.jpg`)]);
    });
    const rows = Math.ceil(times.length / COLS);
    const out = join(outDir, `${name}.jpg`);
    ffmpeg(["-framerate", "1", "-i", join(tmp, "%04d.jpg"), "-vf", `tile=${COLS}x${rows}:padding=4:color=0x202020`, "-frames:v", "1", "-q:v", "3", out]);
    return out;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const one = arg("--clip");
const written = [];
if (one) {
  if (!probe[one]) throw new Error(`Clip ${one} steht nicht in edit/probe.json`);
  const from = Number(arg("--from", "0")), to = Math.min(Number(arg("--to", probe[one].duration)), probe[one].duration - 0.05);
  const fps = Number(arg("--fps", "8"));
  const times = [];
  for (let t = from; t <= to + 1e-6; t += 1 / fps) times.push(r3(t));
  for (let k = 0; k < times.length; k += PER) {
    written.push(sheet(one, times.slice(k, k + PER), `${one}_dense_${from}-${to}${k ? `_p${k / PER + 1}` : ""}`, 300));
  }
} else {
  for (const [id, p] of Object.entries(probe)) {
    const step = p.duration <= 24 ? Math.max(0.5, p.duration / PER) : 1.0;
    const times = [];
    for (let t = Math.min(0.2, p.duration / 2); t < p.duration - 0.05; t += step) times.push(r3(t));
    for (let k = 0; k < times.length; k += PER) {
      written.push(sheet(id, times.slice(k, k + PER), k ? `${id}_p${k / PER + 1}` : id, 384));
    }
  }
}
for (const f of written) console.log(rel(f, root));
if (!font) console.log("Hinweis: keine Systemschrift gefunden, Zeitmarken fehlen auf den Kacheln.");
