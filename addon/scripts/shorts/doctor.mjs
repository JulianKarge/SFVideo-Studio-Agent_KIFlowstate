#!/usr/bin/env node
// doctor.mjs: Prueft, ob das Studio Shorts bauen kann. Zeigt nie Schluessel an, nur ob sie gesetzt sind.
//
//   node scripts/shorts/doctor.mjs           Werkzeuge, Schluessel, Stimme, Musik, Vorlagen
//   node scripts/shorts/doctor.mjs --voice   zusaetzlich die ElevenLabs-Stimme abfragen (kostenlos)

import { run, hfVersion, hasKey, loadConfig, readJson, existsSync, join, studioRoot, listFiles, AUDIO_EXT, hasFlag, loadEnv } from "./lib.mjs";

const rows = [];
const ok = (name, good, detail) => rows.push({ name, state: good === null ? "optional" : good ? "ok" : "fehlt", detail });

const node = Number(process.versions.node.split(".")[0]);
ok("Node.js 22+", node >= 22, process.versions.node);
for (const tool of ["ffmpeg", "ffprobe"]) {
  const r = run(tool, ["-version"], { allowFail: true });
  ok(tool, r.status === 0, r.status === 0 ? String(r.stdout).split("\n")[0].split(" ").slice(0, 3).join(" ") : "nicht gefunden");
}
const filters = String(run("ffmpeg", ["-hide_banner", "-filters"], { allowFail: true }).stdout || "");
for (const f of ["zoompan", "sidechaincompress", "alimiter", "tile"]) ok(`FFmpeg-Filter ${f}`, filters.includes(` ${f} `), "");
ok("FFmpeg-Filter zscale (nur fuer HDR-Handyvideos)", filters.includes(" zscale ") ? true : null, filters.includes(" zscale ") ? "" : "ohne zscale: HDR-Clips vorher in SDR umwandeln");
ok("Hyperframes (gepinnt)", hfVersion() !== "latest", hfVersion());
ok("brand/tokens.json", existsSync(join(studioRoot, "brand", "tokens.json")), "");
const cfgPath = join(studioRoot, "shorts", "config.json");
ok("shorts/config.json", existsSync(cfgPath), existsSync(cfgPath) ? "" : "Vorlage: shorts/config.example.json kopieren");
const cfg = loadConfig();
ok("Formate", existsSync(join(studioRoot, "shorts", "formats", `${cfg.default_format}.json`)), `Standard: ${cfg.default_format}`);
for (const id of ["short-hook", "short-label", "short-counter", "short-points", "short-captions", "short-outro"]) ok(`Vorlage ${id}`, existsSync(join(studioRoot, "library", id, "compositions", "block.html")), "");
ok("ELEVENLABS_API_KEY", hasKey("ELEVENLABS_API_KEY") ? true : null, hasKey("ELEVENLABS_API_KEY") ? "gesetzt" : "optional: Stimme und genauere Transkripte");
ok("PEXELS_API_KEY", hasKey("PEXELS_API_KEY") ? true : null, hasKey("PEXELS_API_KEY") ? "gesetzt" : "optional: fremdes Videomaterial (kostenlos)");
ok("Stimme in config", cfg.voice.voice_id ? true : null, cfg.voice.voice_id ? `${cfg.voice.voice_name ?? ""} ${cfg.voice.voice_id}` : "keine (eigene Aufnahme oder nur Musik geht trotzdem)");
const music = listFiles(join(studioRoot, "resources", "music"), AUDIO_EXT);
const cat = readJson(join(studioRoot, "resources", "music", "catalog.json"), { tracks: [] });
const missing = music.filter((f) => !cat.tracks.some((t) => f.replace(/\\/g, "/").endsWith(t.file)));
ok("Musik-Pool", music.length ? missing.length === 0 : null, music.length ? `${music.length} Tracks${missing.length ? `, ${missing.length} ohne Lizenzeintrag im catalog.json` : ""}` : "leer: Shorts laufen dann ohne Musik");

if (hasFlag("--voice") && cfg.voice.voice_id && hasKey("ELEVENLABS_API_KEY")) {
  const res = await fetch(`https://api.elevenlabs.io/v1/voices/${cfg.voice.voice_id}`, { headers: { "xi-api-key": loadEnv().ELEVENLABS_API_KEY.trim() } });
  const name = res.ok ? (await res.json()).name : null;
  ok("Stimme erreichbar", res.ok && (!cfg.voice.voice_name || name === cfg.voice.voice_name), res.ok ? name : `Status ${res.status}`);
}

const w = Math.max(...rows.map((r) => r.name.length));
for (const r of rows) console.log(`${r.name.padEnd(w)}  ${r.state.padEnd(8)}  ${r.detail}`);
process.exitCode = rows.some((r) => r.state === "fehlt") ? 1 : 0;
