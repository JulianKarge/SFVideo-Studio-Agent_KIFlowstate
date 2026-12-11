#!/usr/bin/env node
// install.mjs: installiert die Shorts-Erweiterung in ein Video-Studio aus Teil 1.
//
//   node install.mjs <studio-ordner>            zeigt, was passieren wuerde (nichts wird geschrieben)
//   node install.mjs <studio-ordner> --apply    installiert
//
// Kopiert addon/ in das Studio, ohne vorhandene Dateien zu ueberschreiben (geaenderte Dateien werden nur
// gemeldet). Traegt die sechs Shorts-Vorlagen in library/index.json ein (status "candidate"), haengt einen
// Abschnitt an AGENTS.md, ergaenzt .env.example (PEXELS_API_KEY) und .gitignore (projects/*/edit/ und den
// Ordner .shortform-pack/ mit dieser Erweiterung) und legt shorts/config.json aus der Vorlage an.
// Mehrfach ausfuehrbar: was schon da ist, bleibt.

import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const here = dirname(fileURLToPath(import.meta.url));
const addon = join(here, "addon");
const target = resolve(process.cwd(), process.argv[2] ?? ".");
const apply = process.argv.includes("--apply");
const rel = (p, base = target) => relative(base, p).replace(/\\/g, "/");
const hash = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");

function fail(msg) { console.error(`\n✗ ${msg}`); process.exit(1); }

if (!existsSync(join(target, "AGENTS.md")) || !existsSync(join(target, "brand", "tokens.json")) || !existsSync(join(target, "scripts", "build-tokens.mjs"))) {
  fail(`${target} ist kein Studio aus Teil 1 (AGENTS.md, brand/tokens.json und scripts/build-tokens.mjs fehlen). Erst das Starter-Paket von Teil 1 einrichten.`);
}
const node = Number(process.versions.node.split(".")[0]);
if (node < 22) fail(`Node.js ${process.versions.node} ist zu alt, gebraucht wird 22 oder neuer.`);

const plan = { add: [], same: [], differs: [] };
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else {
      const to = join(target, relative(addon, p));
      if (!existsSync(to)) plan.add.push([p, to]);
      else if (hash(p) === hash(to)) plan.same.push(to);
      else plan.differs.push([p, to]);
    }
  }
}
walk(addon);

// library/index.json ergaenzen
const PNG_AT = { "short-hook": 1.2, "short-label": 1.6, "short-counter": 3.2, "short-points": 5.4, "short-captions": 1.8, "short-outro": 1.4 };
const LIB_ENTRIES = [
  ["short-hook", "Hook-Zeile (Shorts)", "Grosse Hook-Zeile in den ersten Sekunden, Woerter springen nacheinander herein, ein Wort markiert.", 2.6, ["text", "emphasis", "sub"]],
  ["short-label", "Karte (Shorts)", "Titel und Zusatz neben der Person: Uebung, Thema, Name, Ort.", 3.0, ["kicker", "title", "sub"]],
  ["short-counter", "Satz- und Wiederholungszaehler (Shorts)", "Satz-Struktur mit Varianten, Zahl zaehlt bei jeder Wiederholung hoch (ticks) oder zeigt das Ziel.", 4.0, ["label", "sets", "active", "ticks", "unit"]],
  ["short-points", "Punkte (Shorts)", "Zwei bis vier Punkte erscheinen zur Sprache: Vorteile, Fehler, Schritte.", 6.0, ["title", "items", "kind", "at"]],
  ["short-captions", "Untertitel (Shorts)", "Eingebrannte Untertitel, 1 bis 4 Woerter pro Karte, gesprochenes Wort in Akzentfarbe.", 3.0, ["cards", "y"]],
  ["short-outro", "Outro (Shorts)", "Marken-Abschluss, hoechstens 2 Sekunden: Name aus brand/tokens.json und Aufforderung.", 2.0, ["brand", "cta"]],
];
const idxPath = join(target, "library", "index.json");
const idx = existsSync(idxPath) ? JSON.parse(readFileSync(idxPath, "utf8")) : { entries: [] };
const pin = JSON.parse(readFileSync(join(target, "package.json"), "utf8")).hyperframes?.version ?? "latest";
const newEntries = LIB_ENTRIES.filter(([id]) => !idx.entries.some((e) => e.id === id)).map(([id, title, purpose, dur, vars]) => ({
  id, title, purpose, source: `library/${id}/compositions/block.html`, preview_host: `library/${id}/index.html`, readme: "shorts/README.md",
  preview: `library/${id}/previews/${id}_${String(PNG_AT[id]).replace(".", "-")}s.png`, duration_seconds: dur, canvas: { width: 1080, height: 1920, fps: 30 },
  variables: vars.map((v) => ({ id: v, type: "param" })), media: [],
  render: `node scripts/render.mjs ${id} --quality draft --png ${PNG_AT[id]}`, used_by: "scripts/shorts/build.mjs (Kopie je Einsatz, Parameter im /*PARAMS*/-Block)",
  dependencies: [`hyperframes@${pin}`, "gsap@3.14.2 (CDN)"], status: "candidate", approved_on: null, kind: "short-overlay",
}));

const AGENTS_START = "<!-- shortform:start -->";
const AGENTS_BLOCK = `${AGENTS_START}
## Shorts (Erweiterung aus Teil 2)

Hochformat-Shorts (1080x1920, 30 fps, hoechstens 60 s) aus Clips plus Auftrag. Ablauf im Skill \`shortform\`,
Einrichtung im Skill \`shortform-setup\`, fremdes Material und Rechte im Skill \`shortform-sources\`.

- Ein Short ist ein Projekt \`projects/<JJJJ-MM-TT>_<name>/\` aus \`shorts/_template/\`: Clips und Auftrag
  (\`brief.m4a\` oder \`brief.md\`) in \`inputs/\`, alles Erzeugte in \`edit/\`, Ergebnis in \`exports/\`.
- Der Agent schreibt die Entscheidungen (\`brief.json\`, \`clips.json\`, \`edl.json\`, \`script.md\`), die Skripte in
  \`scripts/shorts/\` messen, pruefen und bauen. Aufbau der Dateien: \`shorts/README.md\`.
- Erst Plan (\`edit/plan.md\`) zeigen, dann bauen. Hook ab Frame 0, Marke erst im Outro, Grafiken nie ueber
  Kopf oder Rumpf, Text nie in der Plattform-Oberflaeche.
- Formate (Vokabular, Tempo, Grafiken, Fragen): \`shorts/formats/\`. Einstellungen: \`shorts/config.json\`.
- Stimme nur die aus \`shorts/config.json\` oder eine eigene Aufnahme. Musik nur mit Lizenzeintrag in
  \`resources/music/catalog.json\`. Fremde Clips nur ueber \`scripts/shorts/broll.mjs\` (Pexels, ohne Ton).
- Fertig heisst: \`verify.mjs --final\` ohne Befund, Bildstreifen angesehen, \`exports/post.md\` geschrieben.
<!-- shortform:end -->
`;
const agentsPath = join(target, "AGENTS.md");
const agents = readFileSync(agentsPath, "utf8");
const agentsNeeds = !agents.includes(AGENTS_START);

const envPath = join(target, ".env.example");
const envAdd = "\n# Pexels (optional, kostenlos): fremdes Videomaterial fuer Shorts ueber die API.\n# Schluessel anlegen: https://www.pexels.com/api/ (du selbst). Lizenz: kommerziell nutzbar.\nPEXELS_API_KEY=\n";
const envNeeds = !existsSync(envPath) || !readFileSync(envPath, "utf8").includes("PEXELS_API_KEY");
const giPath = join(target, ".gitignore");
const giNow = existsSync(giPath) ? readFileSync(giPath, "utf8") : "";
// Jede Zeile nur anhaengen, wenn sie noch fehlt (auch bei einem zweiten Lauf nach einem Update der Erweiterung).
const giLines = [["projects/*/edit/", "# Shorts: Arbeitsdateien und Zwischenspeicher"], [".shortform-pack/", "# Shorts: geklonte Erweiterung (eigenes Git-Repo, gehoert nicht ins Studio-Repo)"]]
  .filter(([line]) => !giNow.split(/\r?\n/).some((l) => l.trim() === line));
const giAdd = giLines.map(([line, why]) => `\n${why}\n${line}\n`).join("");
const giNeeds = giLines.length > 0;
const cfgPath = join(target, "shorts", "config.json");
const cfgNeeds = !existsSync(cfgPath);

console.log(`Studio: ${target}`);
console.log(`Neu: ${plan.add.length} Dateien. Schon gleich: ${plan.same.length}. Abweichend (bleiben unveraendert): ${plan.differs.length}.`);
for (const [, to] of plan.differs) console.log(`  ! ${rel(to)} existiert mit anderem Inhalt, nicht ueberschrieben`);
console.log(`library/index.json: ${newEntries.length} Vorlagen neu eintragen.`);
console.log(`AGENTS.md: ${agentsNeeds ? "Abschnitt Shorts anhaengen" : "Abschnitt schon vorhanden"}.`);
console.log(`.env.example: ${envNeeds ? "PEXELS_API_KEY ergaenzen" : "ok"}. .gitignore: ${giNeeds ? `${giLines.map(([l]) => l).join(" und ")} ergaenzen` : "ok"}. shorts/config.json: ${cfgNeeds ? "aus Vorlage anlegen" : "vorhanden"}.`);

if (!apply) {
  console.log("\nNichts geschrieben. Installieren mit: node install.mjs <studio-ordner> --apply");
  process.exit(0);
}
for (const [from, to] of plan.add) { mkdirSync(dirname(to), { recursive: true }); copyFileSync(from, to); }
if (newEntries.length) { idx.entries.push(...newEntries); idx.updated = new Date().toISOString().slice(0, 10); writeFileSync(idxPath, JSON.stringify(idx, null, 2) + "\n", "utf8"); }
if (agentsNeeds) writeFileSync(agentsPath, agents.replace(/\s*$/, "\n\n") + AGENTS_BLOCK, "utf8");
if (envNeeds) writeFileSync(envPath, (existsSync(envPath) ? readFileSync(envPath, "utf8") : "") + envAdd, "utf8");
if (giNeeds) writeFileSync(giPath, giNow + giAdd, "utf8");
// config.json ist die Vorlage ohne deren Hinweistext (der erklaert nur die Vorlage selbst).
if (cfgNeeds) writeFileSync(cfgPath, readFileSync(join(target, "shorts", "config.example.json"), "utf8").replace(/^\s*"_hinweis": "Vorlage\.[^\n]*\n/m, ""), "utf8");
console.log("\n✓ Installiert. Weiter mit: node scripts/build-tokens.mjs, dann node scripts/shorts/doctor.mjs, dann Skill shortform-setup.");
