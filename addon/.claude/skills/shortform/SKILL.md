---
name: shortform
description: Aus einem Ordner mit Clips plus einem Auftrag (brief.md oder Sprachnachricht brief.m4a) ein fertiges 9:16-Short bauen, mit Schnitt auf Musik oder Sprache, Zooms, Zeitraffer, Grafiken, Untertiteln, optional ElevenLabs-Stimme oder eigener Aufnahme, optional Pexels-Material, Selbstpruefung und Posting-Paket. Greift bei "mach ein Short aus ...", "neues Short: <Thema>", "hier sind meine Clips", einem projects/<datum>_<name>/ mit inputs/ und brief.*, oder Feedback zu einem Short.
---

# Shortform: vom Ordner zum fertigen Short

Lies zuerst `AGENTS.md`, `brand/identity.md`, `brand/preferences.md`, `shorts/config.json`, das Format aus
`shorts/formats/<id>.json` und `shorts/README.md` (Aufbau der Dateien). Alle Befehle laufen im Studio-Stammordner.

## Arbeitsweise

- Du bist das Gehirn: Du schreibst `brief.json`, `clips.json`, `edl.json`, `script.md` und `post_draft.json`.
  Die Skripte messen, pruefen und bauen. Gib keine Entscheidung an ein Skript ab.
- Erst der Plan, dann der Schnitt. Nichts wird gebaut, bevor der Mensch den Plan in `edit/plan.md` bestaetigt hat,
  ausser er hat ausdruecklich gesagt, dass er nur das fertige Ergebnis sehen will.
- Hoechstens eine gebuendelte Rueckfrage, und nur fuer Dinge, die das Ergebnis stark aendern (Modus, Stimme).
  Alles andere: Standard aus dem Format nehmen und im Plan sichtbar machen.
- Zahlen (Wiederholungen, Saetze, Preise, Daten) kommen nur aus dem Auftrag oder aus geprueften Quellen.
- Originale in `inputs/` werden nie veraendert. Fremdes Material nur ueber `broll.mjs` (Pexels, mit Lizenz).
- Kosten nennen, bevor sie entstehen: ElevenLabs-Zeichen (Sprechtext) und Scribe-Sekunden (Sprachnachricht).

## 1. Projekt anlegen und Material lesen

1. Neues Projekt: `projects/<JJJJ-MM-TT>_<kurzname>/` als Kopie von `shorts/_template/`. Clips nach `inputs/`,
   Sprachnachricht als `inputs/brief.m4a` (oder `brief.md`), eigene Sprachaufnahme nach `inputs/voice/`.
   Liegen Dateien in `inbox/`, verschieben (nicht kopieren) und das in `PROJECT.md` notieren.
2. `node scripts/shorts/intake.mjs <projekt>`: Clips messen, IDs vergeben, Sprachnachricht transkribieren.
3. `edit/brief_transcript.md` lesen und `edit/brief.json` schreiben (nur Gesagtes; bei Selbstkorrektur gilt das
   Letzte). Ein langes Gespraechsvideo mit vielen Themen ist kein Clip-Short: dann mehrere Shorts planen (`count`).
4. `node scripts/shorts/sheets.mjs <projekt>` und **jeden** Kontaktbogen in `edit/contact_sheets/` ansehen.
5. `edit/clips.json` schreiben: Inhalt, Variante, Winkel, Abstand, nutzbare Fenster mit `core_box`, Momente,
   Qualitaet, Sicherheit. Fuer Wiederholungen mit Zaehler: dichter Bogen
   `node scripts/shorts/sheets.mjs <projekt> --clip c03 --from 1 --to 15 --fps 8` und `ticks` eintragen.

## 2. Schnitt planen

1. `edit/edl.json` schreiben. Regeln aus dem Format (`cutting`, `pacing`) und diese Grundsaetze:
   - Hook ab Frame 0: der staerkste Moment und eine Hook-Zeile (`short-hook`), Ergebnis vor Erklaerung.
   - Kein Logo und kein Marken-Intro am Anfang. Die Marke kommt im Outro (hoechstens 2 s).
   - Schnittlaengen mischen, Winkel und Abstand wechseln, Zoom-Fahrten statt Standbild, Zeitraffer fuer Wege.
   - Jede Grafik hat einen Grund (Name, Zahl, Punkt, Struktur). Lieber weniger.
   - Mit Stimme: Bild zeigt, wovon die Zeile gerade spricht.
2. `node scripts/shorts/check.mjs <projekt>`: Fehler beheben (EDL aendern, nicht die Regel), bis keine Fehler bleiben.
   Warnungen bewusst entscheiden.
3. Mit Stimme: `edit/script.md` schreiben (Abschnitt `## Sprechtext`, Zeilen `- [start] Text`, siehe `shorts/README.md`)
   und die Zeichenzahl nennen.
4. **Stopp.** Zeig `edit/plan.md`, das Skript und zwei, drei Kontaktboegen. Warte auf Ok oder Korrekturen.

## 3. Bauen

1. Musik (wenn im Plan): Track aus `resources/music/` mit Eintrag in `catalog.json` waehlen (oder `inputs/music/`),
   in `edl.audio.music.file` eintragen, dann `node scripts/shorts/music.mjs <projekt>` (bestes Fenster, Schnitte
   auf den Beat). Leerer Pool: ohne Musik weiter, nie etwas herunterladen.
2. Stimme: `node scripts/shorts/voice.mjs <projekt>` (ElevenLabs, nur die Stimme aus `shorts/config.json`) oder
   `node scripts/shorts/voice.mjs <projekt> --own inputs/voice/<datei> --at 0.1`. Danach
   `node scripts/shorts/captions.mjs <projekt>`.
3. Soundeffekte sparsam: ein leiser Whoosh vor echten Szenenwechseln und ins Outro, aus `resources/sfx/`.
4. `node scripts/shorts/check.mjs <projekt>` erneut (Zeiten haben sich durch den Beat verschoben).
5. `node scripts/shorts/build.mjs <projekt> segments`, dann `mix`, dann `compose`.
   Meldet compose einen Platzierungsfehler: Zoom oder Mitte des Shots aendern oder Zone wechseln, nie die Person verdecken.
6. `node scripts/shorts/build.mjs <projekt> preview` fuer einen schnellen Blick, dann `final`.

## 4. Pruefen und abgeben

1. `node scripts/shorts/verify.mjs <projekt> projects/<projekt>/exports/<name>_final.mp4 --final`.
2. Jeden Bildstreifen in `edit/verify/` ansehen: Gesicht und Bewegung im Bild, keine Grafik ueber Kopf oder Rumpf,
   Text lesbar und nicht abgeschnitten, nichts in der Plattform-Oberflaeche (oben, unten, rechts), Outro sitzt.
   Hoechstens drei Korrekturrunden, dann ehrlich berichten.
3. `edit/post_draft.json` schreiben und `node scripts/shorts/package.mjs <projekt>` -> `exports/post.md`.
4. `PROJECT.md` aktualisieren (was gerendert wurde, wo, was offen ist). Dem Menschen das Video zeigen
   (`exports/<name>_720p.mp4` ist die kleine Handy-Kopie) und `post.md`.

## Feedback

Nur die betroffenen Teile aendern und neu bauen. Unveraenderte Shots und Sprechzeilen kommen aus dem Zwischenspeicher.

| Geaendert | Neu ausfuehren |
|---|---|
| Shot-Reihenfolge, In/Out, Tempo | check, music, (voice, captions wenn Zeiten wandern), build segments/mix/compose/final |
| nur Zoom oder Mitte | build segments, compose, final |
| Sprechtext | voice, captions, build mix, compose, final |
| Grafik-Text oder -Zeit | check, build compose, final |
| Musik-Track | music, build mix, final |

"Ab jetzt immer" oder "merk dir das" -> Eintrag in `brand/preferences.md` (Datum, Regel, Anlass). Eine Korrektur
an einem Short bleibt in dessen `PROJECT.md`.

## Fremdes Material

Siehe Skill `shortform-sources`: Pexels-Suche, Vorschaubilder ansehen, laden ohne Ton, Lizenz in
`edit/broll_licenses.json`, danach `intake.mjs` erneut.
