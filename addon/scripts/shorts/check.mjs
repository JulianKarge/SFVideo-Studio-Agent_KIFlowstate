#!/usr/bin/env node
// check.mjs: prueft die Entscheidungsdateien und schreibt den Klartext-Plan.
//
//   node scripts/shorts/check.mjs <projekt>            pruefen, edl.json normalisieren, edit/plan.md schreiben
//   node scripts/shorts/check.mjs <projekt> --quiet    nur Fehler und Warnungen
//
// Liest edit/brief.json, edit/clips.json und edit/edl.json (die schreibt der Agent selbst). Rechnet Grafiken und
// Soundeffekte mit anchor und Zaehler mit ticks_from neu aus (Aufbau in shorts/README.md). Fehler blockieren
// den Bau, Warnungen sind Geschmacksregeln aus dem Format und landen im Plan. Normalisiert die EDL:
// In- und Out-Punkte auf das 30-fps-Raster, total_duration_s aus den Shots berechnet.
// Exit-Code 1 bei Fehlern.

import {
  projectRoot, editDir, readJson, writeJson, writeText, loadFormat, loadConfig, FPS, frames, shotDur, shotStarts, r3, join,
  existsSync, hasFlag, rel, resolveAnchors, studioRoot,
} from "./lib.mjs";
import { coreRect, intersects, placeAll, PlacementError, CAPTION_BAND, windowFor } from "./layout.mjs";

const root = projectRoot(process.argv[2]);
const edit = editDir(root);
const brief = readJson(join(edit, "brief.json"));
const clipsDoc = readJson(join(edit, "clips.json"));
const edl = readJson(join(edit, "edl.json"));
const intake = readJson(join(edit, "intake.json"));
const fmt = loadFormat(edl.format || brief.format);
const cfg = loadConfig();
const byId = new Map(clipsDoc.clips.map((c) => [c.id, { ...c, ...(intake.clips.find((i) => i.id === c.id) || {}) }]));

const findings = [];
const err = (shot, code, msg) => findings.push({ sev: "Fehler", shot, code, msg });
const warn = (shot, code, msg) => findings.push({ sev: "Warnung", shot, code, msg });

// ---------- Struktur ----------
const MODES = Object.keys(fmt.pacing.shot_bounds_s);
if (!MODES.includes(edl.mode)) err(null, "mode", `Modus "${edl.mode}" gibt es im Format ${fmt.id} nicht (${MODES.join(", ")})`);
if (!Array.isArray(edl.shots) || !edl.shots.length) err(null, "shots", "Keine Shots in edl.json");
edl.overlays ??= [];
edl.audio ??= { music: null, voice: null, sfx: [], atmo: false };
edl.audio.sfx ??= [];
edl.sources ??= {};

for (const s of edl.shots) {
  const c = byId.get(s.source);
  if (!c) { err(s.id, "source", `Clip ${s.source} fehlt in clips.json`); continue; }
  edl.sources[s.source] = c.file;
  s.speed ??= 1;
  s.role ??= "body";
  s.transition ??= "cut";
  s.framing = { zoom_start: 1, zoom_end: 1, center_start: [0.5, 0.5], center_end: [0.5, 0.5], ease: "inOutCubic", ...(s.framing || {}) };
  // Out-Punkt so legen, dass die Ausgabedauer ganze Frames hat.
  const outFrames = frames(shotDur(s));
  s.out = r3(s.in + (outFrames / FPS) * s.speed);
}
const { starts, total } = shotStarts(edl);
edl.total_duration_s = r3(total);
// Grafiken und Soundeffekte mit anchor an ihre Shots haengen, Zaehler-Ticks aus clips.json umrechnen.
for (const n of resolveAnchors(edl, byId)) findings.push({ sev: n.sev, shot: n.id, code: n.code, msg: n.msg });

// ---------- Regeln ----------
const P = fmt.pacing;
const mode = edl.mode;
const [lo, hi] = P.shot_bounds_s[mode] ?? [1, 5];
if (total > 60 + 1 / FPS) err(null, "over_60s", `Gesamtlaenge ${total.toFixed(1)} s ist ueber 60 s`);
const target = brief.length_target ?? P.length_default_s?.[mode];
if (target && Math.abs(total - target) > (P.length_tolerance ?? 0.2) * target) warn(null, "length", `${total.toFixed(1)} s statt Ziel ${target} s`);

const speeds = P.speeds ?? [0.5, 1, 2, 4, 6, 8, 10, 12];
let slowmos = 0;
edl.shots.forEach((s, i) => {
  const c = byId.get(s.source);
  if (!c) return;
  const d = frames(shotDur(s)) / FPS;
  const f = s.framing;
  if (s.in < 0 || s.out > c.duration + 0.05) err(s.id, "range", `${s.in}-${s.out} s liegt ausserhalb des Clips (${c.duration} s)`);
  if (Math.max(f.zoom_start, f.zoom_end) > c.zoom_cap + 1e-9) err(s.id, "zoom_cap", `Zoom ${Math.max(f.zoom_start, f.zoom_end)} ueber ${c.zoom_cap} fuer ${c.width}x${c.height}`);
  if (Math.min(f.zoom_start, f.zoom_end) < 1) err(s.id, "zoom_min", "Zoom unter 1.0 gibt schwarze Raender");
  if (!speeds.some((v) => Math.abs(v - s.speed) < 1e-6)) err(s.id, "speed", `Tempo ${s.speed}x nicht erlaubt (${speeds.join(", ")})`);
  if (s.speed < 1) { slowmos++; if (!c.slowmo_ok) err(s.id, "slowmo", `Zeitlupe braucht mindestens 60 fps, Quelle hat ${c.fps}`); }
  if (Math.abs(c.width / c.height - 9 / 16) > 0.01 && (f.center_start[0] !== f.center_end[0] || f.center_start[1] !== f.center_end[1]) && f.zoom_start === 1 && f.zoom_end === 1) {
    warn(s.id, "pan_no_zoom", "Schwenk ohne Zoom auf Querformat bewegt nur den 9:16-Ausschnitt; gewollt?");
  }
  if (s.role === "outro") { if (d > (P.outro_max_s ?? 2) + 1 / FPS) err(s.id, "outro", `Outro ${d.toFixed(1)} s, erlaubt ${P.outro_max_s ?? 2} s`); }
  else if (s.speed <= 1 && (d < lo - 1 / FPS || d > hi + 1 / FPS)) warn(s.id, "shot_length", `${d.toFixed(1)} s ausserhalb ${lo}-${hi} s (${mode})`);
  if (d > (P.max_static_s ?? 6) && f.zoom_start === f.zoom_end && f.center_start.join() === f.center_end.join()) warn(s.id, "static", `${d.toFixed(1)} s ohne Bewegung im Bild`);
  if (c.windows?.length && !windowFor(s, c)) err(s.id, "window", "liegt in keinem nutzbaren Fenster aus clips.json");
  else if (c.windows?.length && !(c.windows.some((w) => w.in - 0.05 <= s.in && s.out <= w.out + 0.05))) err(s.id, "window", `${s.in}-${s.out} s liegt nicht komplett in einem nutzbaren Fenster`);
  if (i >= 2) {
    const look = (x) => { const k = byId.get(x.source) || {}; return `${k.angle}|${k.distance}|${Math.round(Math.max(x.framing.zoom_start, x.framing.zoom_end) * 10)}`; };
    if (look(edl.shots[i - 2]) === look(edl.shots[i - 1]) && look(edl.shots[i - 1]) === look(s)) warn(s.id, "monotony", "drei Shots in Folge mit gleichem Winkel, Abstand und Zoom");
  }
});
if (slowmos > (P.slowmo_max ?? 1)) warn(null, "slowmo_count", `Zeitlupe ${slowmos}x, empfohlen hoechstens ${P.slowmo_max ?? 1}x`);
if (edl.shots[0]?.role !== "hook") warn(edl.shots[0]?.id, "hook", "Der erste Shot sollte der Hook sein (role: hook)");
if (edl.shots[0] && frames(shotDur(edl.shots[0])) / FPS > (P.hook_max_s ?? 2.5) + 1.5 / FPS) warn(edl.shots[0].id, "hook_long", `Hook-Shot ${(frames(shotDur(edl.shots[0])) / FPS).toFixed(1)} s, Ziel hoechstens ${P.hook_max_s ?? 2.5} s`);

// Derselbe Moment zweimal?
edl.shots.forEach((a, i) => edl.shots.slice(i + 1).forEach((b) => {
  if (a.source === b.source && Math.max(a.in, b.in) < Math.min(a.out, b.out) - 0.1) warn(b.id, "same_moment", `zeigt denselben Moment wie ${a.id}`);
}));

// ---------- Grafiken ----------
const captionsOn = !!edl.captions && mode !== "music";
const allowed = new Set(fmt.overlays);
const shotsIn = (a, b) => edl.shots.filter((s, i) => starts[i] < b - 0.005 && a < starts[i] + frames(shotDur(s)) / FPS - 0.005);
for (const o of edl.overlays) {
  if (!allowed.has(o.kind)) err(o.id, "overlay_kind", `Grafik ${o.kind} gehoert nicht zum Format ${fmt.id} (${[...allowed].join(", ")})`);
  if (!(o.end > o.start)) err(o.id, "overlay_time", "Ende muss nach dem Start liegen");
  if (o.end > total + 1 / FPS) err(o.id, "overlay_time", `endet nach dem Video (${o.end} > ${total.toFixed(2)})`);
  if (o.kind === "short-outro" && o.end - o.start > (cfg.outro.max_s ?? 2) + 1 / FPS) err(o.id, "outro", `Outro ${(o.end - o.start).toFixed(1)} s, erlaubt ${cfg.outro.max_s ?? 2} s`);
  // Zaehler: Zahl muss zum Bild passen, die letzte Wiederholung muss lesbar bleiben.
  const ticks = o.kind === "short-counter" && Array.isArray(o.params?.ticks) ? o.params.ticks : [];
  if (ticks.length) {
    const goal = o.params.sets?.[o.params.active ?? 0]?.reps;
    if (goal != null && goal !== ticks.length) warn(o.id, "count_mismatch", `Satz-Chip nennt ${goal} Wiederholungen, im Bild zaehlt der Zaehler ${ticks.length}: Zahl in sets anpassen oder den Shot so schneiden, dass beides stimmt`);
    const late = o.end - o.start - Math.max(...ticks);
    if (late < 0.4) warn(o.id, "last_tick", `letzte Wiederholung ${late.toFixed(2)} s vor dem Ende der Grafik: die Endzahl ist kaum lesbar. Shot spaeter enden lassen oder die Grafik ueber den Schnitt stehen lassen (anchor.end_offset)`);
  }
}
// Platzierung: der Reihe nach, zeitgleiche Grafiken weichen einander aus.
placeAll(edl.overlays, (o) => shotsIn(o.start, o.end).map((s) => coreRect(s, byId.get(s.source))).filter(Boolean), captionsOn).forEach((p, i) => {
  const o = edl.overlays[i];
  if (p instanceof PlacementError) { delete o.placed; err(o.id, "placement", p.message); }
  else if (p) o.placed = { anchor: p.anchor, x: p.x, y: p.y, w: p.w };
});
// Untertitel ueber Kopf/Rumpf?
if (captionsOn) {
  const capPath = join(edit, "captions.json");
  const cards = existsSync(capPath) ? readJson(capPath).cards : null;
  edl.shots.forEach((s, i) => {
    const a0 = starts[i], a1 = a0 + frames(shotDur(s)) / FPS;
    if (cards && !cards.some((c) => c.start < a1 && a0 < c.end)) return; // in diesem Shot laeuft kein Untertitel
    const r = coreRect(s, byId.get(s.source)); if (r && intersects(r, CAPTION_BAND)) warn(s.id, "caption_over_person", "Untertitelband liegt ueber Kopf oder Rumpf: Ausschnitt nach unten verschieben oder Untertitel hoeher (captions_y in edl)"); });
}

// ---------- Ton ----------
const a = edl.audio;
if (a.music && !existsSync(join(root, a.music.file)) && !existsSync(join(root, "..", "..", a.music.file))) err(null, "music_file", `Musik fehlt: ${a.music.file}`);
if ((mode === "explainer") && !a.voice && brief.voice !== "none") warn(null, "voice", "Erklaervideo ohne Stimme: voice.mjs ausfuehren oder eigene Aufnahme eintragen");
for (const c of a.sfx) if (c.t > total) err(null, "sfx", `Soundeffekt bei ${c.t} s liegt nach dem Ende`);

writeJson(join(edit, "edl.json"), edl);

// ---------- Plan in Klartext ----------
const errors = findings.filter((f) => f.sev === "Fehler");
const fmtT = (t) => `${t.toFixed(1)} s`;
const lines = [];
lines.push(`# Plan: ${brief.topic ?? intake.project}`, "");
lines.push(`Format ${fmt.title ?? fmt.id}, Modus ${mode}, Laenge ${fmtT(total)}${target ? ` (Ziel ${target} s)` : ""}.`);
// Musik mit Titel aus dem Katalog und Tempo, sobald der Track in der EDL steht (vor dem Plan waehlen).
let musicLine = brief.music ? `noch kein Track gewaehlt (Wunsch: ${brief.music})` : "keine";
if (a.music) {
  const name = a.music.file.split("/").pop();
  const entry = (readJson(join(studioRoot, "resources", "music", "catalog.json"), { tracks: [] }).tracks || []).find((t) => t.file === name);
  const beats = readJson(join(edit, "beats.json"), null);
  musicLine = `${entry?.title ?? name}${entry?.license ? ` (${entry.license})` : ""}${beats?.bpm ? `, ${beats.bpm} BPM, ab ${a.music.start ?? 0} s im Track` : ""}`;
}
lines.push(`Stimme: ${a.voice ? "ja" : brief.voice === "none" || mode === "music" ? "keine" : `${brief.voice ?? "offen"} (noch nicht erzeugt)`}. Musik: ${musicLine}. Untertitel: ${captionsOn ? "ja" : "nein"}.`, "");
lines.push("## Shots", "", "| # | Zeit | Clip | Inhalt | Bild | Tempo | Rolle |", "|---|---|---|---|---|---|---|");
edl.shots.forEach((s, i) => {
  const c = byId.get(s.source) || {};
  const f = s.framing;
  const zoom = f.zoom_start === f.zoom_end ? `${f.zoom_start}x` : `${f.zoom_start}x -> ${f.zoom_end}x`;
  lines.push(`| ${s.id} | ${fmtT(starts[i])} | ${s.source} | ${[c.subject, c.variant].filter(Boolean).join(", ") || "-"}${s.note ? `: ${s.note}` : ""} | ${[c.angle, c.distance].filter(Boolean).join("/")} ${zoom} | ${s.speed}x | ${s.role} |`);
});
if (edl.overlays.length) {
  lines.push("", "## Grafiken", "", "| Zeit | Grafik | Text | Platz |", "|---|---|---|---|");
  for (const o of edl.overlays) {
    let text = Object.entries(o.params || {}).filter(([, v]) => typeof v === "string" && v).map(([, v]) => v).join(" / ");
    if (o.kind === "short-counter") {
      const n = (o.params?.ticks || []).length || o.params?.sets?.[o.params?.active ?? 0]?.reps;
      if (n) text += `${text ? " / " : ""}${(o.params?.ticks || []).length ? "zaehlt bis" : "zeigt"} ${n}`;
    }
    lines.push(`| ${fmtT(o.start)}-${fmtT(o.end)} | ${o.kind} | ${text || "-"} | ${o.placed?.anchor ?? (o.kind === "short-outro" ? "Vollbild" : "-")} |`);
  }
}
const unsure = clipsDoc.clips.filter((c) => (c.confidence ?? 1) < 0.6);
if (unsure.length) lines.push("", "## Unsicher", "", ...unsure.map((c) => `- ${c.id}: ${c.subject ?? "?"} (${c.notes || "bitte pruefen"})`));
if (findings.length) lines.push("", "## Hinweise", "", ...findings.map((f) => `- ${f.sev}${f.shot ? ` ${f.shot}` : ""}: ${f.msg}`));
lines.push("", errors.length ? "**Noch nicht baubar: erst die Fehler beheben.**" : "Baubar. Nach deinem Ok: Musik, Stimme, Untertitel, Bau, Vorschau.");
writeText(join(edit, "plan.md"), lines.join("\n") + "\n");

for (const f of findings) console.log(`${f.sev === "Fehler" ? "✗" : "!"} ${f.sev}${f.shot ? ` ${f.shot}` : ""} [${f.code}]: ${f.msg}`);
if (!hasFlag("--quiet")) console.log(`${edl.shots.length} Shots, ${edl.overlays.length} Grafiken, ${fmtT(total)}. Plan: ${rel(join(edit, "plan.md"), root)}`);
process.exit(errors.length ? 1 : 0);
