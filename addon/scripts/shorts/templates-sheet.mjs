#!/usr/bin/env node
// templates-sheet.mjs: rendert die sechs Shorts-Vorlagen in der aktuellen Marke und legt ihre Standbilder
// nebeneinander auf einen Kontaktbogen.
//
//   node scripts/shorts/templates-sheet.mjs            rendern (Entwurfsqualitaet) und Bogen bauen
//   node scripts/shorts/templates-sheet.mjs --no-render  nur den Bogen aus vorhandenen Standbildern
//
// Ergebnis: library/shorts-vorlagen.png (6 Bilder, je 360x640). Marke kommt aus brand/tokens.json.

import { spawnSync } from "node:child_process";
import { studioRoot, join, existsSync, ffmpeg, hasFlag, isWin, fail, rel } from "./lib.mjs";

const TEMPLATES = [["short-hook", 1.2], ["short-label", 1.6], ["short-counter", 3.2], ["short-points", 5.4], ["short-captions", 1.8], ["short-outro", 1.4]];
const pngOf = (id, t) => join(studioRoot, "library", id, "previews", `${id}_${String(t).replace(".", "-")}s.png`);

if (!hasFlag("--no-render")) {
  for (const [id, t] of TEMPLATES) {
    const args = ["scripts/render.mjs", id, "--quality", "draft", "--png", String(t)];
    const r = spawnSync(process.execPath, args, { cwd: studioRoot, encoding: "utf8", shell: false });
    if (r.status !== 0) fail(`Render von ${id} fehlgeschlagen:\n${(r.stdout + r.stderr).slice(-800)}`);
    console.log(`gerendert: ${id}`);
  }
}
const missing = TEMPLATES.filter(([id, t]) => !existsSync(pngOf(id, t)));
if (missing.length) fail(`Standbild fehlt: ${missing.map(([id]) => id).join(", ")}. Erst ohne --no-render ausfuehren.`);
const inputs = TEMPLATES.flatMap(([id, t]) => ["-i", pngOf(id, t)]);
const scaled = TEMPLATES.map((_, i) => `[${i}]scale=360:640[v${i}]`).join(";");
const out = join(studioRoot, "library", "shorts-vorlagen.png");
ffmpeg([...inputs, "-filter_complex", `${scaled};${TEMPLATES.map((_, i) => `[v${i}]`).join("")}hstack=inputs=${TEMPLATES.length}`, "-frames:v", "1", out]);
console.log(`Kontaktbogen: ${rel(out)}`);
void isWin;
