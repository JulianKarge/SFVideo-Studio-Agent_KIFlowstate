#!/usr/bin/env node
// broll.mjs: fremdes Videomaterial ueber die Pexels-API suchen und lizenzsauber ins Projekt holen.
//
//   node scripts/shorts/broll.mjs search <projekt> "<suchbegriff>" [--n 8] [--min-dur 4]
//   node scripts/shorts/broll.mjs get <projekt> <pexels-id> [<pexels-id> ...]
//
// search schreibt Kandidaten nach edit/broll_candidates.json und je Treffer ein Vorschaubild nach
// edit/broll_previews/ (der Agent sieht sie sich an, bevor er etwas laedt). get laedt die beste Hochkant-Datei
// (hoechstens 4K) nach inputs/broll/pexels_<id>.mp4, OHNE Tonspur (Stock-Clips tragen oft fremde Musik), und
// traegt Fotograf, Link und Lizenz in edit/broll_licenses.json ein. Danach intake.mjs erneut ausfuehren.
// Braucht PEXELS_API_KEY in .env (kostenlos auf pexels.com/api). Pexels-Lizenz: kommerziell nutzbar,
// Namensnennung nicht Pflicht, aber erwuenscht; Personen und Marken im Bild nicht als Werbetraeger darstellen.

import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { projectRoot, editDir, readJson, writeJson, loadEnv, ffmpeg, mkdirSync, existsSync, join, fail, arg, r3, rel } from "./lib.mjs";
import { rmSync } from "node:fs";

const cmd = process.argv[2];
const root = projectRoot(process.argv[3]);
const edit = editDir(root);
const key = (loadEnv().PEXELS_API_KEY || "").trim();
if (!key) fail("PEXELS_API_KEY fehlt in .env. Kostenlosen Schluessel auf https://www.pexels.com/api/ anlegen und in .env eintragen.");

async function pexels(path) {
  const res = await fetch(`https://api.pexels.com${path}`, { headers: { Authorization: key } });
  if (res.status === 429) fail("Pexels: Kontingent fuer diese Stunde erschoepft (200 Anfragen/Stunde). Spaeter erneut.");
  if (!res.ok) fail(`Pexels antwortet ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

function bestFile(v) {
  const files = (v.video_files || []).filter((f) => f.file_type === "video/mp4" && f.height >= f.width && f.height <= 3840);
  files.sort((a, b) => Math.abs(a.height - 1920) - Math.abs(b.height - 1920) || b.height - a.height);
  return files[0] ?? null;
}

async function download(url, to) {
  const res = await fetch(url);
  if (!res.ok || !res.body) fail(`Download fehlgeschlagen (${res.status})`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(to));
}

if (cmd === "search") {
  const q = process.argv[4];
  if (!q) fail('Suchbegriff fehlt: node scripts/shorts/broll.mjs search <projekt> "city night"');
  const n = Number(arg("--n", "8")), minDur = Number(arg("--min-dur", "4"));
  const j = await pexels(`/videos/search?query=${encodeURIComponent(q)}&orientation=portrait&per_page=${Math.min(40, n * 2)}`);
  const cands = (j.videos || []).filter((v) => v.duration >= minDur && bestFile(v)).slice(0, n).map((v) => {
    const f = bestFile(v);
    return { id: v.id, duration: v.duration, width: f.width, height: f.height, fps: f.fps, page: v.url, author: v.user?.name, author_url: v.user?.url, image: v.image };
  });
  const prevDir = join(edit, "broll_previews");
  mkdirSync(prevDir, { recursive: true });
  for (const c of cands) {
    if (!c.image) continue;
    const p = join(prevDir, `pexels_${c.id}.jpg`);
    if (!existsSync(p)) await download(c.image, p);
  }
  writeJson(join(edit, "broll_candidates.json"), { query: q, candidates: cands });
  for (const c of cands) console.log(`${c.id}  ${c.width}x${c.height}  ${c.duration} s  ${c.author}  ${c.page}`);
  console.log(`Vorschaubilder: ${rel(prevDir, root)}. Laden: node scripts/shorts/broll.mjs get <projekt> <id>`);
} else if (cmd === "get") {
  const ids = process.argv.slice(4).filter((x) => /^\d+$/.test(x));
  if (!ids.length) fail("Pexels-ID fehlt.");
  const dir = join(root, "inputs", "broll");
  mkdirSync(dir, { recursive: true });
  const licPath = join(edit, "broll_licenses.json");
  const lic = readJson(licPath, []);
  for (const id of ids) {
    const v = await pexels(`/videos/videos/${id}`);
    const f = bestFile(v);
    if (!f) { console.log(`${id}: keine Hochkant-Datei, uebersprungen`); continue; }
    const tmp = join(dir, `.pexels_${id}.download.mp4`), out = join(dir, `pexels_${id}.mp4`);
    await download(f.link, tmp);
    ffmpeg(["-i", tmp, "-map", "0:v:0", "-c", "copy", "-an", "-movflags", "+faststart", out]);
    rmSync(tmp, { force: true });
    const entry = { file: `inputs/broll/pexels_${id}.mp4`, provider: "Pexels", id: v.id, url: v.url, credit: `${v.user?.name ?? "unbekannt"} auf Pexels`, author_url: v.user?.url, license: "Pexels License (https://www.pexels.com/license/)", width: f.width, height: f.height, duration: r3(v.duration), downloaded: new Date().toISOString().slice(0, 10), audio: "entfernt" };
    const i = lic.findIndex((x) => x.file === entry.file);
    if (i >= 0) lic[i] = entry; else lic.push(entry);
    console.log(`${id} -> ${entry.file} (${f.width}x${f.height}, ohne Ton), ${entry.credit}`);
  }
  writeJson(licPath, lic);
  console.log("Jetzt intake.mjs erneut ausfuehren, damit die B-Roll-Clips IDs bekommen.");
} else {
  fail("Aufruf: broll.mjs search <projekt> \"<begriff>\" | broll.mjs get <projekt> <id>");
}
