#!/usr/bin/env node
// transcribe.mjs: Audio oder Video -> Woerter mit Zeitmarken (JSON).
//
//   node scripts/shorts/transcribe.mjs <datei> [--out pfad.json] [--engine auto|elevenlabs|local]
//
// auto: ElevenLabs Scribe, wenn ELEVENLABS_API_KEY in .env steht (genauer, kostet Kontingent),
// sonst lokal mit "hyperframes transcribe" (Whisper, kostenlos, laedt beim ersten Mal ein Modell).
// Ergebnis: { engine, language, text, words: [{ text, start, end }] }. Zwischenspeicher pro Datei-Inhalt,
// damit dieselbe Datei nie zweimal bezahlt wird.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { readFileSync } from "node:fs";
import {
  loadEnv, loadConfig, fileSha, readJson, writeJson, hf, ffmpeg, fail, arg, existsSync, join, dirname, basename, readdirSync, r3,
} from "./lib.mjs";

const ISO3 = { de: "deu", en: "eng", fr: "fra", es: "spa", it: "ita", nl: "nld", pl: "pol", pt: "por", tr: "tur" };

async function scribe(file, language) {
  const key = loadEnv().ELEVENLABS_API_KEY;
  const form = new FormData();
  form.append("model_id", "scribe_v2");
  form.append("timestamps_granularity", "word");
  if (language) form.append("language_code", ISO3[language] ?? language);
  form.append("file", new Blob([readFileSync(file)]), basename(file));
  const res = await fetch("https://api.elevenlabs.io/v1/speech-to-text", { method: "POST", headers: { "xi-api-key": key }, body: form });
  if (!res.ok) throw new Error(`ElevenLabs Scribe antwortet ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const j = await res.json();
  const words = (j.words || []).filter((w) => w.type === "word").map((w) => ({ text: w.text, start: r3(w.start), end: r3(w.end) }));
  return { engine: "elevenlabs-scribe_v2", language: j.language_code || language, text: j.text || words.map((w) => w.text).join(" "), words };
}

// Sucht in beliebigem JSON nach Wortlisten mit start/end (die Ausgabe von hyperframes transcribe).
function collectWords(node, out = []) {
  if (Array.isArray(node)) node.forEach((n) => collectWords(n, out));
  else if (node && typeof node === "object") {
    const t = node.text ?? node.word;
    if (typeof t === "string" && typeof node.start === "number" && typeof node.end === "number" && !/\s/.test(t.trim())) {
      out.push({ text: t.trim(), start: r3(node.start), end: r3(node.end) });
    } else Object.values(node).forEach((v) => collectWords(v, out));
  }
  return out;
}

function local(file, language) {
  const dir = mkdtempSync(join(tmpdir(), "shorts-asr-"));
  try {
    const wav = join(dir, "audio.wav");
    ffmpeg(["-i", file, "-vn", "-ac", "1", "-ar", "16000", wav]);
    const model = language === "en" ? "small.en" : "small";
    const res = hf(["transcribe", wav, "--json", "-d", dir, "-m", model, ...(language ? ["-l", language] : [])], { cwd: dir });
    let words = [];
    try { words = collectWords(JSON.parse(res.stdout)); } catch { /* Ausgabe war kein reines JSON */ }
    if (!words.length) {
      for (const n of readdirSync(dir)) if (n.endsWith(".json")) words = words.length ? words : collectWords(readJson(join(dir, n)));
    }
    if (!words.length) throw new Error("hyperframes transcribe lieferte keine Woerter");
    words.sort((a, b) => a.start - b.start);
    return { engine: `hyperframes-whisper-${model}`, language, text: words.map((w) => w.text).join(" "), words };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function transcribe(file, { cacheDir, engine = "auto", language } = {}) {
  const lang = language ?? loadConfig().language;
  const digest = fileSha(file).slice(0, 16);
  const cache = cacheDir ? join(cacheDir, `${digest}.json`) : null;
  if (cache && existsSync(cache)) return readJson(cache);
  const useEleven = engine === "elevenlabs" || (engine === "auto" && (loadEnv().ELEVENLABS_API_KEY || "").trim());
  const result = useEleven ? await scribe(file, lang) : local(file, lang);
  result.source = basename(file);
  if (cache) writeJson(cache, result);
  return result;
}

if (process.argv[1] && process.argv[1].endsWith("transcribe.mjs")) {
  const file = process.argv[2];
  if (!file || !existsSync(file)) fail("Datei fehlt. Aufruf: node scripts/shorts/transcribe.mjs <datei> [--out x.json]");
  const out = arg("--out");
  const res = await transcribe(file, { engine: arg("--engine", "auto"), cacheDir: out ? dirname(out) : undefined });
  if (out) writeJson(out, res);
  console.log(`${res.engine}: ${res.words.length} Woerter`);
  console.log(res.text);
}
