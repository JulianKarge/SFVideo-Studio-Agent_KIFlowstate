#!/usr/bin/env node
// captions.mjs: Woerter mit Zeitmarken -> Untertitel-Karten (1 bis 4 Woerter im Sprechrhythmus).
//
//   node scripts/shorts/captions.mjs <projekt>
//
// Liest edit/transcript_vo.json, schreibt edit/captions.json: { cards: [{ start, end, text, words:[...] }] }.
// Eine Karte endet an Satzzeichen, an Sprechpausen ueber 0,35 s, nach max_words Woertern oder max_chars Zeichen
// (shorts/config.json) und nie auf einem kleinen Fuellwort wie "und" oder "den".

import { projectRoot, editDir, readJson, writeJson, loadConfig, join, r3 } from "./lib.mjs";

const WEAK = {
  de: new Set(["und", "oder", "aber", "der", "die", "das", "den", "dem", "des", "ein", "eine", "einen", "einem", "in", "im", "an", "am", "auf", "mit", "zu", "zum", "zur", "von", "vom", "für", "bei", "ist", "nicht", "so", "wie", "dass", "wenn"]),
  en: new Set(["and", "or", "but", "the", "a", "an", "in", "on", "at", "to", "of", "for", "with", "is", "not", "so", "that", "if"]),
};

const root = projectRoot(process.argv[2]);
const edit = editDir(root);
const cfg = loadConfig();
const { max_words: maxW, max_chars: maxC } = cfg.captions;
const weak = WEAK[cfg.language] ?? new Set();
const words = readJson(join(edit, "transcript_vo.json")).words.filter((w) => w.text.trim());
const edl = readJson(join(edit, "edl.json"));
const outro = (edl.overlays || []).find((o) => o.kind === "short-outro");
// Untertitel enden vor dem Outro, damit sie nicht ueber der Marken-Karte stehen.
const total = outro ? outro.start : edl.total_duration_s;

const cards = [];
let cur = [];
const flush = () => {
  if (!cur.length) return;
  cards.push({ start: r3(cur[0].start), end: r3(cur.at(-1).end), text: cur.map((w) => w.text).join(" "), words: cur.map((w) => ({ text: w.text, start: w.start, end: w.end })) });
  cur = [];
};
words.forEach((w, i) => {
  const next = words[i + 1];
  cur.push(w);
  const text = cur.map((x) => x.text).join(" ");
  const bare = w.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const punct = /[.!?,;:…]$/.test(w.text);
  const pause = next ? next.start - w.end > 0.35 : true;
  const full = cur.length >= maxW || text.length >= maxC;
  const nextFits = next && (text + " " + next.text).length <= maxC + 4 && cur.length < maxW + 1;
  if (punct || pause || !next) flush();
  else if (full) { if (weak.has(bare) && nextFits) return; flush(); }
});
flush();
// Luecken schliessen: eine Karte bleibt bis kurz vor der naechsten stehen, hoechstens 0,6 s ueber das letzte Wort hinaus.
cards.forEach((c, i) => {
  const nextStart = cards[i + 1]?.start ?? total;
  c.end = r3(Math.min(nextStart - 0.02, c.end + 0.6, total));
});
const kept = cards.filter((c) => c.end - c.start > 0.15);
writeJson(join(edit, "captions.json"), { cards: kept });
console.log(`${kept.length} Untertitel-Karten aus ${words.length} Woertern.`);
for (const c of kept.slice(0, 8)) console.log(`  [${c.start.toFixed(2)}-${c.end.toFixed(2)}] ${c.text}`);
if (kept.length > 8) console.log("  ...");
