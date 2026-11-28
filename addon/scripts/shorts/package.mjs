#!/usr/bin/env node
// package.mjs: Posting-Paket fuer YouTube Shorts, TikTok und Reels.
//
//   node scripts/shorts/package.mjs <projekt>
//
// Liest edit/post_draft.json (schreibt der Agent: title, description, hashtags, cover_text, post_time, notes)
// und schreibt exports/post.md. Prueft die Grenzen: Titel hoechstens 60 Zeichen, 3 bis 8 Hashtags,
// keine verbotenen Woerter aus brand/voice.md bzw. brand/identity.md (Abschnitt "Verboten" / "Nie").
// Traegt die Exporte und Musik-Lizenzen ins project.json ein.

import { projectRoot, editDir, readJson, writeJson, writeText, readFileSync, existsSync, join, basename, studioRoot, listFiles, fail } from "./lib.mjs";

const root = projectRoot(process.argv[2]);
const edit = editDir(root);
const draft = readJson(join(edit, "post_draft.json"));
const edl = readJson(join(edit, "edl.json"));
const problems = [];
if (!draft.title || draft.title.length > 60) problems.push(`Titel ${draft.title?.length ?? 0} Zeichen (hoechstens 60)`);
const tags = (draft.hashtags || []).map((t) => (t.startsWith("#") ? t : `#${t}`));
if (tags.length < 3 || tags.length > 8) problems.push(`${tags.length} Hashtags (3 bis 8)`);

// Verbotene Woerter aus der Marke einsammeln (Zeilen unter einer Ueberschrift mit "verboten" oder "nie").
const banned = [];
for (const f of ["voice.md", "identity.md"].map((n) => join(studioRoot, "brand", n)).filter(existsSync)) {
  let inside = false;
  for (const line of readFileSync(f, "utf8").split(/\r?\n/)) {
    if (/^#+\s/.test(line)) { inside = /verboten|nie |never|avoid/i.test(line); continue; }
    if (inside) for (const m of line.matchAll(/"([^"]+)"|„([^“]+)“/g)) banned.push((m[1] || m[2]).toLowerCase());
  }
}
const all = `${draft.title} ${draft.description} ${tags.join(" ")}`.toLowerCase();
for (const b of banned) if (all.includes(b)) problems.push(`verbotenes Wort "${b}"`);

// Lizenzen der verwendeten Musik und B-Roll.
const credits = [];
const musicCat = readJson(join(studioRoot, "resources", "music", "catalog.json"), { tracks: [] });
if (edl.audio?.music) {
  const t = musicCat.tracks.find((x) => edl.audio.music.file.endsWith(x.file));
  credits.push(t ? `Musik: ${t.title} (${t.source}, ${t.license})${t.credit ? `, ${t.credit}` : ""}` : `Musik: ${edl.audio.music.file} (Lizenz im Katalog nachtragen!)`);
  if (!t) problems.push("Musik steht nicht in resources/music/catalog.json");
}
const broll = readJson(join(edit, "broll_licenses.json"), []);
for (const b of broll) if (Object.values(edl.sources || {}).some((f) => f.endsWith(b.file))) credits.push(`Video: ${b.credit} (${b.provider}, ${b.license}) ${b.url}`);

const name = basename(root).replace(/^\d{4}-\d{2}-\d{2}_/, "");
const exportsList = listFiles(join(root, "exports"), new Set([".mp4"])).map((f) => `exports/${basename(f)}`);
const md = [
  `# Posting-Paket: ${draft.title}`, "",
  `Datei: ${exportsList.find((f) => f.endsWith("_final.mp4")) ?? "noch nicht gerendert"}`, "",
  "## Titel", "", draft.title, "",
  "## Beschreibung", "", draft.description ?? "", "",
  "## Hashtags", "", tags.join(" "), "",
  ...(draft.cover_text ? ["## Cover-Text", "", draft.cover_text, ""] : []),
  ...(draft.post_time ? ["## Vorschlag Postzeit", "", draft.post_time, ""] : []),
  ...(credits.length ? ["## Quellen und Lizenzen (in die Beschreibung, wenn die Lizenz es verlangt)", "", ...credits.map((c) => `- ${c}`), ""] : []),
  ...(draft.notes ? ["## Notizen", "", draft.notes, ""] : []),
  ...(problems.length ? ["## Bitte pruefen", "", ...problems.map((p) => `- ${p}`), ""] : []),
].join("\n");
writeText(join(root, "exports", "post.md"), md);
const pj = readJson(join(root, "project.json"), { kind: "short" });
writeJson(join(root, "project.json"), { ...pj, kind: "short", exports: exportsList.concat("exports/post.md"), credits });
console.log(md);
if (problems.length) process.exitCode = 1;
