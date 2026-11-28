#!/usr/bin/env node
// voice.mjs: Sprechtext fuer das Short, mit ElevenLabs oder aus deiner eigenen Aufnahme.
//
//   node scripts/shorts/voice.mjs <projekt>                       ElevenLabs, Zeilen aus edit/script.md
//   node scripts/shorts/voice.mjs <projekt> --own inputs/voice/x.m4a [--at 0.2]   eigene Aufnahme
//   node scripts/shorts/voice.mjs <projekt> --check               nur pruefen, ob die Stimme erreichbar ist (kostenlos)
//
// edit/script.md enthaelt den Abschnitt "## Sprechtext" mit Zeilen "- [<start s>] <text>". Jede Zeile wird
// einzeln mit Zeitmarken erzeugt und nach Inhalt zwischengespeichert (edit/vo/), damit eine geaenderte Zeile
// nur sich selbst neu kostet. Ergebnis: edit/vo.wav (auf der Zeitleiste) und edit/transcript_vo.json (jedes
// Wort mit Start und Ende, fuer Untertitel und das Absenken der Musik).
// Nur die Stimme aus shorts/config.json wird benutzt. Fehlt sie, bricht das Skript ab: kein Ersatz.

import { transcribe } from "./transcribe.mjs";
import {
  projectRoot, editDir, readJson, writeJson, readFileSync, writeFileSync, existsSync, mkdirSync, join, resolve, loadEnv, loadConfig,
  ffmpeg, probeMedia, fail, arg, hasFlag, sha, r3, rel,
} from "./lib.mjs";

const API = "https://api.elevenlabs.io/v1";
const LINE = /^-\s*\[(\d+(?:\.\d+)?)\]\s*(.+?)\s*$/;
const MIN_GAP = 0.12;

const root = projectRoot(process.argv[2]);
const edit = editDir(root);
const cfg = loadConfig();
const edlPath = join(edit, "edl.json");

function spokenLines(md) {
  const out = [];
  let inside = false;
  for (const raw of md.split(/\r?\n/)) {
    if (raw.startsWith("## ")) { inside = /^##\s+Sprechtext\s*$/i.test(raw.trim()); continue; }
    const m = inside && raw.trim().match(LINE);
    if (m) out.push({ start: Number(m[1]), text: m[2] });
  }
  return out;
}

function wordsFromAlignment(al) {
  const words = [];
  let cur = null;
  al.characters.forEach((ch, i) => {
    const s = al.character_start_times_seconds[i], e = al.character_end_times_seconds[i];
    if (/\s/.test(ch)) { if (cur) words.push(cur); cur = null; return; }
    if (!cur) cur = { text: "", start: s, end: e };
    cur.text += ch; cur.end = e;
  });
  if (cur) words.push(cur);
  return words;
}

async function api(path, init = {}) {
  const key = (loadEnv().ELEVENLABS_API_KEY || "").trim();
  if (!key) fail("ELEVENLABS_API_KEY fehlt in .env. Ohne Schluessel: eigene Aufnahme mit --own nutzen.");
  const res = await fetch(`${API}${path}`, { ...init, headers: { "xi-api-key": key, "Content-Type": "application/json", ...(init.headers || {}) } });
  if (!res.ok) throw new Error(`ElevenLabs ${path} antwortet ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

async function checkVoice() {
  const v = cfg.voice;
  if (v.provider === "none") fail("In shorts/config.json ist keine Stimme eingestellt (voice.provider none). Eigene Aufnahme: --own inputs/voice/<datei>.");
  if (!v.voice_id) fail("Keine Stimme in shorts/config.json (voice.voice_id). Erst im Skill shortform-setup festlegen.");
  const info = await api(`/voices/${v.voice_id}`).catch((e) => fail(`Stimme ${v.voice_id} nicht erreichbar: ${e.message}. Kein Ersatz.`));
  if (v.voice_name && info.name !== v.voice_name) fail(`Stimme heisst jetzt "${info.name}", erwartet "${v.voice_name}". Bitte pruefen, kein Ersatz.`);
  const settings = await api(`/voices/${v.voice_id}/settings`).catch(() => null);
  return { info, settings };
}

function assemble(lines, total, out) {
  const inputs = [], chains = [];
  lines.forEach((ln, k) => {
    inputs.push("-i", ln.path);
    const ms = Math.round(ln.start * 1000);
    chains.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${ms}|${ms}[a${k}]`);
  });
  const mix = lines.map((_, k) => `[a${k}]`).join("");
  ffmpeg([...inputs, "-filter_complex", `${chains.join(";")};${mix}amix=inputs=${lines.length}:normalize=0,apad,atrim=0:${total.toFixed(3)}[out]`, "-map", "[out]", "-ar", "48000", "-ac", "2", out]);
}

const edl = readJson(edlPath);
const total = edl.total_duration_s;

main: {
if (hasFlag("--check")) {
  const { info } = await checkVoice();
  console.log(`Stimme erreichbar: ${info.name} (${cfg.voice.voice_id}).`);
  break main;
}

const own = arg("--own");
if (own) {
  const src = resolve(root, own);
  if (!existsSync(src)) fail(`Aufnahme nicht gefunden: ${own}`);
  const at = Number(arg("--at", "0"));
  const vo = join(edit, "vo.wav");
  ffmpeg(["-i", src, "-af", `aresample=48000,aformat=channel_layouts=stereo,adelay=${Math.round(at * 1000)}|${Math.round(at * 1000)},apad,atrim=0:${total.toFixed(3)}`, "-ar", "48000", "-ac", "2", vo]);
  const t = await transcribe(src, { cacheDir: join(edit, "transcripts") });
  const words = t.words.map((w) => ({ ...w, start: r3(w.start + at), end: r3(w.end + at) })).filter((w) => w.start < total);
  writeJson(join(edit, "transcript_vo.json"), { engine: t.engine, words });
  edl.audio.voice = { file: "edit/vo.wav", gain_db: 0, kind: "own", source: own.replace(/\\/g, "/") };
  writeJson(edlPath, edl);
  const dur = probeMedia(src).duration;
  console.log(`Eigene Aufnahme ${own} (${dur} s) ab ${at} s eingesetzt, ${words.length} Woerter.${at + dur > total ? ` Achtung: laenger als das Video (${total} s), Ende wird abgeschnitten.` : ""}`);
  break main;
}

const scriptPath = join(edit, "script.md");
if (!existsSync(scriptPath)) fail("edit/script.md fehlt (Abschnitt ## Sprechtext mit Zeilen - [start] Text).");
const lines = spokenLines(readFileSync(scriptPath, "utf8"));
if (!lines.length) fail("Keine Zeilen unter ## Sprechtext gefunden.");
const { info, settings } = await checkVoice();
const voDir = join(edit, "vo");
mkdirSync(voDir, { recursive: true });
let words = [], prevEnd = -1, chars = 0;
const placed = [];
for (const [i, ln] of lines.entries()) {
  const key = sha(JSON.stringify([ln.text, cfg.voice.voice_id, cfg.voice.model_id, settings])).slice(0, 16);
  const mp3 = join(voDir, `${key}.mp3`), alJson = join(voDir, `${key}.json`);
  let al;
  if (existsSync(mp3) && existsSync(alJson)) al = readJson(alJson);
  else {
    chars += ln.text.length;
    const body = { text: ln.text, model_id: cfg.voice.model_id, ...(settings ? { voice_settings: settings } : {}) };
    const j = await api(`/text-to-speech/${cfg.voice.voice_id}/with-timestamps?output_format=mp3_44100_128`, { method: "POST", body: JSON.stringify(body) });
    writeFileSync(mp3, Buffer.from(j.audio_base64, "base64"));
    al = j.alignment;
    writeJson(alJson, al); // zuletzt geschrieben = vollstaendig
  }
  const lw = wordsFromAlignment(al);
  const end = ln.start + (lw.at(-1)?.end ?? 0);
  if (ln.start < prevEnd + MIN_GAP) fail(`Zeile ${i + 1} ("${ln.text}") bei ${ln.start} s ueberlappt die vorige (endet ${prevEnd.toFixed(2)} s). Startzeit spaeter setzen.`);
  if (end > total) console.log(`! Zeile ${i + 1} endet bei ${end.toFixed(2)} s, das Video ist ${total} s lang.`);
  prevEnd = end;
  words = words.concat(lw.map((w) => ({ text: w.text, start: r3(ln.start + w.start), end: r3(ln.start + w.end) })));
  placed.push({ n: i + 1, start: ln.start, end: r3(end), text: ln.text, path: mp3, file: rel(mp3, root) });
}
assemble(placed, total, join(edit, "vo.wav"));
writeJson(join(edit, "vo", "lines.json"), placed.map(({ path, ...x }) => x));
writeJson(join(edit, "transcript_vo.json"), { engine: `elevenlabs:${info.name}`, words });
edl.audio.voice = { file: "edit/vo.wav", gain_db: 0, kind: "elevenlabs" };
writeJson(edlPath, edl);
for (const p of placed) console.log(`[${p.start.toFixed(2)}-${p.end.toFixed(2)}] ${p.text}`);
console.log(`Stimme ${info.name}: ${placed.length} Zeilen, ${chars} neue Zeichen abgerechnet (Rest aus dem Zwischenspeicher).`);
}
