// layout.mjs: Bildausschnitt (9:16 aus jeder Quelle) und Platzierung der Grafiken neben der Person.
//
// Alle Rechtecke sind [x, y, w, h] in Ausgabepixeln (1080x1920). Die Plattform-Oberflaeche von
// YouTube Shorts, TikTok und Reels belegt oben die Statusleiste, unten Titel und Beschreibung und
// rechts die Knoepfe. Dort liegt nie Text.

import { W, H } from "./lib.mjs";

export const SAFE = { top: 200, bottom: 1520, right_x: 930, right_from_y: 760 };
export const CAPTION_BAND = [150, 1290, 780, 210];
export const MARGIN = 24;
// Abstand zwischen zwei Grafiken, die gleichzeitig zu sehen sind.
export const GAP = 16;

// Kasten und erlaubte Ankerpunkte je Grafik-Art, in Reihenfolge der Vorliebe: [Name, x, y, Breite?].
// x = "R" heisst rechtsbuendig: oben mit 60 px Rand (x = 1020 - Breite), neben den Plattform-Knoepfen
// (unterhalb y 760) buendig mit deren linker Kante (x = 930 - Breite).
// Die unteren Plaetze der breiten Grafiken sind 870 px breit, damit sie links von den Knoepfen enden.
export const BOXES = {
  "short-hook": { box: [960, 340], anchors: [["oben", 60, 230], ["unten", 60, 960, 870], ["unten-tief", 60, 1210, 870]] },
  "short-label": { box: [640, 200], anchors: [["oben-links", 60, 230], ["oben-rechts", "R", 230], ["unten-links", 60, 1060], ["unten-rechts", "R", 1060]] },
  "short-counter": { box: [620, 230], anchors: [["oben-links", 60, 230], ["oben-rechts", "R", 230], ["unten-links", 60, 1030]] },
  "short-points": { box: [960, 520], anchors: [["oben", 60, 230], ["unten", 60, 740, 870]] },
};

// Geschaetzte Groesse aus dem Text (gleiche Regeln wie in den Vorlagen), damit kurze Karten auch neben der Person Platz finden.
// width: Breite des Ankerplatzes fuer die breiten Grafiken (Hook, Punkte), sonst 960.
export function boxSize(kind, params = {}, width = undefined) {
  const len = (s) => String(s ?? "").length;
  if (kind === "short-label") {
    const t = len(params.title), s = len(params.sub), k = len(params.kicker);
    const tfs = t > 12 ? Math.max(44, Math.floor((70 * 12) / t)) : 70;
    const sfs = s > 26 ? Math.max(26, Math.floor((38 * 26) / s)) : 38;
    const inner = Math.max(t * 0.6 * tfs, s * 0.52 * sfs, k * 0.7 * 28);
    const h = 46 + (k ? 36 : 0) + tfs + (s ? sfs * 1.3 + 6 : 0);
    return [Math.min(640, Math.ceil(inner + 16 + 26 + 34 + 20)), Math.ceil(h)];
  }
  if (kind === "short-hook") {
    const w = width ?? 960;
    const c = len(params.text);
    const fs = c <= 18 ? 120 : c <= 30 ? 104 : c <= 44 ? 88 : 74;
    const lines = Math.max(1, Math.ceil((c * 0.56 * fs) / w));
    return [w, Math.ceil(lines * fs * 1.04 + (params.sub ? 18 + 46 * 1.3 + 20 : 0) + 20)];
  }
  if (kind === "short-points") {
    const w = width ?? 960;
    const items = (params.items || []).slice(0, 4);
    const n = items.length || 3;
    // Im schmaleren Kasten brechen lange Punkte um: je Punkt die Zeilen schaetzen.
    const longest = Math.max(0, ...items.map(len));
    const fs = longest > 34 ? Math.max(34, Math.floor((46 * 34) / longest)) : 46;
    const rows = w >= 960 ? n * 74 : (items.length ? items : ["", "", ""]).reduce((a, t) => a + Math.max(74, Math.ceil((len(t) * 0.52 * fs) / (w - 164)) * fs * 1.15), 0);
    return [w, Math.ceil(64 + (params.title ? 66 + 20 : 0) + rows + (n - 1) * 20)];
  }
  return BOXES[kind]?.box ?? null;
}

const ZONE_NAMES = { top: ["oben", "oben-links", "oben-rechts"], lower: ["unten", "unten-links", "unten-rechts", "unten-tief"] };

export function cropRect(width, height, zoom, center) {
  let bw, bh;
  if (width / height > 9 / 16) { bh = height; bw = height * 9 / 16; } else { bw = width; bh = width * 16 / 9; }
  const w = bw / zoom, h = bh / zoom;
  const x = Math.min(Math.max(center[0] * width - w / 2, 0), width - w);
  const y = Math.min(Math.max(center[1] * height - h / 2, 0), height - h);
  return [x, y, w, h];
}

export function intersects(a, b, m = 0) {
  return a[0] < b[0] + b[2] + m && b[0] - m < a[0] + a[2] && a[1] < b[1] + b[3] + m && b[1] - m < a[1] + a[3];
}

function union(a, b) {
  const x0 = Math.min(a[0], b[0]), y0 = Math.min(a[1], b[1]);
  return [x0, y0, Math.max(a[0] + a[2], b[0] + b[2]) - x0, Math.max(a[1] + a[3], b[1] + b[3]) - y0];
}

function toOutput(box, clip, zoom, center) {
  const [cx, cy, cw, ch] = cropRect(clip.width, clip.height, zoom, center);
  const sx = W / cw, sy = H / ch;
  return [(box[0] * clip.width - cx) * sx, (box[1] * clip.height - cy) * sy, box[2] * clip.width * sx, box[3] * clip.height * sy];
}

export function windowFor(shot, clip) {
  return (clip.windows || []).find((w) => w.in - 0.05 <= shot.in && shot.out <= w.out + 0.05) ?? (clip.windows || [])[0];
}

// Kopf und Rumpf der Hauptperson (core_box) im Ausgabebild, schlimmster Fall ueber Anfangs- und Endausschnitt.
export function coreRect(shot, clip) {
  const win = windowFor(shot, clip);
  if (!win?.core_box) return null;
  const f = shot.framing;
  return union(toOutput(win.core_box, clip, f.zoom_start, f.center_start), toOutput(win.core_box, clip, f.zoom_end, f.center_end));
}

export class PlacementError extends Error {}

// Erster Ankerpunkt, der Kopf und Rumpf freilaesst (und das Untertitelband, wenn Untertitel laufen).
// taken: Rechtecke von Grafiken, die zur selben Zeit schon platziert sind; auch sie bleiben frei.
export function place(kind, zone, cores, captionsOn, params = {}, taken = []) {
  const spec = BOXES[kind];
  if (!spec) return null;
  const allowed = zone && zone !== "auto" ? ZONE_NAMES[zone] ?? [zone] : null;
  for (const [name, ax, y, aw] of spec.anchors) {
    if (allowed && !allowed.includes(name)) continue;
    const [w, h] = boxSize(kind, params, aw);
    // Rechte Plattform-Knoepfe (unterhalb y 760) freihalten: rechtsbuendige Plaetze enden dort an deren linker Kante.
    const beside = y + h > SAFE.right_from_y;
    const x = ax === "R" ? (beside ? SAFE.right_x : W - 60) - w : ax;
    if (x + w > SAFE.right_x && beside) continue;
    // Unten beginnt die Plattform-Oberflaeche (Titel, Beschreibung).
    if (y + h > SAFE.bottom) continue;
    const r = [x, y, w, h];
    if (captionsOn && intersects(r, CAPTION_BAND)) continue;
    if (cores.some((c) => c && intersects(r, c, MARGIN))) continue;
    if (taken.some((t) => t && intersects(r, t, GAP))) continue;
    return { anchor: name, x, y, w, h };
  }
  throw new PlacementError(`kein freier Platz fuer ${kind}${allowed ? ` in Zone ${zone}` : ""}: Ausschnitt (Zoom/Zentrum) aendern, Zone wechseln oder eine gleichzeitige Grafik zeitlich versetzen`);
}

// Alle Grafiken in der Reihenfolge der EDL platzieren. Wer zuerst steht, behaelt seinen Platz; eine spaetere Grafik,
// die sich zeitlich ueberschneidet, weicht auf den naechsten freien Ankerpunkt aus. coresOf(overlay) liefert die
// Kopf-und-Rumpf-Rechtecke der Shots unter der Grafik. Ergebnis je Grafik: Platz, PlacementError oder null (Vollbild).
export function placeAll(overlays, coresOf, captionsOn) {
  const done = [];
  return (overlays || []).map((o) => {
    if (!BOXES[o.kind]) return null;
    const taken = done.filter((d) => d.start < o.end - 0.005 && o.start < d.end - 0.005).map((d) => d.rect);
    try {
      const p = place(o.kind, o.zone ?? "auto", coresOf(o), captionsOn, o.params || {}, taken);
      done.push({ start: o.start, end: o.end, rect: [p.x, p.y, p.w, p.h] });
      return p;
    } catch (e) {
      if (e instanceof PlacementError) return e;
      throw e;
    }
  });
}
