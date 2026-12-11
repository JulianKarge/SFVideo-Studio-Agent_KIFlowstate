#!/usr/bin/env node
// sheets.mjs: Kontaktboegen, damit der Agent das Material ansieht statt es zu raten.
//
//   node scripts/shorts/sheets.mjs <projekt>                          alle Clips, etwa ein Bild pro Sekunde
//   node scripts/shorts/sheets.mjs <projekt> --clip c03 --from 2 --to 6 --fps 8   dichter Bogen fuer Wiederholungen
//   node scripts/shorts/sheets.mjs <projekt> --clip c03 --from 2 --to 6 --fps 6 --crop 0.3,0.15,0.5,0.4
//
// --crop x,y,b,h schneidet jede Kachel auf einen Ausschnitt des Quellbilds zu (Anteile 0 bis 1, wie core_box).
// Bei Weitwinkel-Clips ist die Person sonst zu klein, um Wiederholungen sicher zu zaehlen: Ausschnitt etwas
// groesser als die core_box waehlen. Jede Kachel traegt ihre Quellzeit in Sekunden. Ergebnis:
// edit/contact_sheets/<id>.jpg (bei langen Clips zusaetzlich <id>_p2.jpg ...). Liest edit/probe.json aus intake.mjs.

import { mkdtempSync, rmSync, existsSync as ex } from "node:fs";
import { tmpdir } from "node:os";
import { projectRoot, editDir, readJson, ffmpeg, arg, join, rel, r3, isWin, mkdirSync, fail } from "./lib.mjs";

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

// Ausschnitt fuer dichte Boegen: Anteile des Quellbilds.
const crop = arg("--crop") ? String(arg("--crop")).split(",").map(Number) : null;
if (crop && (crop.length !== 4 || crop.some((v) => !(v >= 0 && v <= 1)) || !(crop[2] > 0 && crop[3] > 0) || crop[0] + crop[2] > 1.0001 || crop[1] + crop[3] > 1.0001)) {
  fail("--crop braucht vier Anteile x,y,b,h zwischen 0 und 1, zum Beispiel --crop 0.3,0.15,0.5,0.4");
}

function sheet(id, times, name, longSide) {
  const p = probe[id];
  const [tw, th] = crop ? tileSize(p.width * crop[2], p.height * crop[3], longSide) : tileSize(p.width, p.height, longSide);
  const cut = crop ? `crop=iw*${crop[2]}:ih*${crop[3]}:iw*${crop[0]}:ih*${crop[1]},` : "";
  const tmp = mkdtempSync(join(tmpdir(), "shorts-sheet-"));
  try {
    times.forEach((t, i) => {
      const label = `drawtext=${fontArg}text='${t.toFixed(2)} s':x=8:y=8:fontsize=${Math.round(th / 14)}:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=6`;
      ffmpeg(["-ss", t.toFixed(3), "-i", join(root, p.file), "-frames:v", "1", "-vf", `${cut}scale=${tw}:${th}:out_range=pc,format=yuvj420p,${label}`, "-q:v", "3", join(tmp, `${String(i).padStart(4, "0")}.jpg`)]);
    });
    const rows = Math.ceil(times.length / COLS);
    const out = join(outDir, `${name}.jpg`);
    ffmpeg(["-framerate", "1", "-i", join(tmp, "%04d.jpg"), "-vf", `tile=${COLS}x${rows}:padding=4:color=0x202020`, "-frames:v", "1", "-q:v", "3", out]);
    return out;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// Ein Clip, der sich nicht lesen laesst (zum Beispiel unvollstaendig kopiert), stoppt nicht die anderen Boegen.
const broken = [];
function safeSheet(id, ...rest) {
  if (broken.includes(id)) return null;
  try { return sheet(id, ...rest); } catch (e) {
    broken.push(id);
    const why = String(e.message || e).split(/\r?\n/).filter((l) => l.trim()).slice(1, 2).join(" ").slice(0, 160);
    console.error(`✗ Clip ${id} (${probe[id].file}) laesst sich nicht lesen${why ? ` (${why.trim()})` : ""}. Die Datei ist vermutlich beschaedigt oder unvollstaendig kopiert: neu nach inputs/ legen, dann intake.mjs und sheets.mjs erneut ausfuehren.`);
    return null;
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
    written.push(safeSheet(one, times.slice(k, k + PER), `${one}_dense_${from}-${to}${crop ? "_crop" : ""}${k ? `_p${k / PER + 1}` : ""}`, crop ? 360 : 300));
  }
} else {
  for (const [id, p] of Object.entries(probe)) {
    const step = p.duration <= 24 ? Math.max(0.5, p.duration / PER) : 1.0;
    const times = [];
    for (let t = Math.min(0.2, p.duration / 2); t < p.duration - 0.05; t += step) times.push(r3(t));
    for (let k = 0; k < times.length; k += PER) {
      written.push(safeSheet(id, times.slice(k, k + PER), k ? `${id}_p${k / PER + 1}` : id, 384));
    }
  }
}
for (const f of written.filter(Boolean)) console.log(rel(f, root));
if (broken.length) process.exitCode = 1;
if (!font) console.log("Hinweis: keine Systemschrift gefunden, Zeitmarken fehlen auf den Kacheln.");
