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
- Hoechstens eine gebuendelte Rueckfrage, und nur fuer Dinge, die das Ergebnis stark aendern (Modus, Stimme,
  abweichende Zahlen). Alles andere: Standard aus dem Format nehmen und im Plan sichtbar machen.
- Zahlen im Bild muessen stimmen. Wiederholungen und Saetze zaehlst du selbst im Material (dichter Kontaktbogen)
  und zeigst deine Zaehlung im Plan. Nennt der Mensch andere Zahlen, sag es und frag, welche gezeigt werden
  soll: seine Zahl geht nur, wenn der Shot genau so viele zeigt (dann entsprechend schneiden). Nie eine Zahl
  einblenden, der das sichtbare Bild widerspricht. Preise, Daten und Fakten nur aus dem Auftrag oder aus
  geprueften Quellen.
- Originale in `inputs/` werden nie veraendert. Fremdes Material nur ueber `broll.mjs` (Pexels, mit Lizenz).
- Kosten nennen, bevor sie entstehen: ElevenLabs-Zeichen (Sprechtext) und Scribe-Sekunden (Sprachnachricht).

## 1. Projekt anlegen und Material lesen

1. Neues Projekt: `projects/<JJJJ-MM-TT>_<kurzname>/` als Kopie von `shorts/_template/`. Clips nach `inputs/`,
   Sprachnachricht als `inputs/brief.m4a` (oder `brief.md`), eigene Sprachaufnahme nach `inputs/voice/`.
   Liegen Dateien in `inbox/`, verschieben (nicht kopieren) und das in `PROJECT.md` notieren.
2. `node scripts/shorts/intake.mjs <projekt>`: Clips messen, IDs vergeben, Sprachnachricht transkribieren.
   Meldet das Skript eine Datei als nicht lesbar, ist sie meist unvollstaendig kopiert: neu ablegen lassen.
3. `edit/brief_transcript.md` lesen und `edit/brief.json` schreiben (nur Gesagtes; bei Selbstkorrektur gilt das
   Letzte). Ein langes Gespraechsvideo mit vielen Themen ist kein Clip-Short: dann mehrere Shorts planen (`count`).
4. `node scripts/shorts/sheets.mjs <projekt>` und **jeden** Kontaktbogen in `edit/contact_sheets/` ansehen.
5. `edit/clips.json` schreiben: Inhalt, Variante, Winkel, Abstand, nutzbare Fenster mit `core_box`, Momente,
   Qualitaet, Sicherheit. Sollen Wiederholungen mitgezaehlt werden, zaehle sie auf einem dichten Bogen:
   `node scripts/shorts/sheets.mjs <projekt> --clip c03 --from 1 --to 15 --fps 8`, bei Weitwinkel-Aufnahmen mit
   `--crop x,y,b,h` auf die Person (Anteile wie bei `core_box`, sonst ist sie zu klein zum Zaehlen). Trag unter
   `reps` **alle** sichtbaren Wiederholungen mit ihren Zeitpunkten ein (`ticks`, Quellsekunden), je Satz ein Eintrag.

## 2. Schnitt planen

1. Musik zuerst (wenn der Auftrag Musik will): Track aus `resources/music/` mit Eintrag in `catalog.json` waehlen
   (oder `inputs/music/`) und in `edl.audio.music.file` eintragen, damit der Plan ihn nennt. Leerer Pool: ohne
   Musik planen, nie etwas herunterladen.
2. `edit/edl.json` schreiben. Regeln aus dem Format (`cutting`, `pacing`) und diese Grundsaetze:
   - Hook ab Frame 0: der staerkste Moment und eine Hook-Zeile (`short-hook`), Ergebnis vor Erklaerung.
     Die Hook-Zeile steht schon im ersten Bild. Findet sie oben keinen Platz (Nahaufnahme), nimmt sie den
     unteren Platz; `zone: "auto"` waehlt selbst.
   - Kein Logo und kein Marken-Intro am Anfang. Die Marke kommt im Outro (hoechstens 2 s).
   - Schnittlaengen mischen, Winkel und Abstand wechseln, Zoom-Fahrten statt Standbild, Zeitraffer fuer Wege.
   - Jede Grafik hat einen Grund (Name, Zahl, Punkt, Struktur). Lieber weniger.
   - Grafiken und Soundeffekte haengen ueber `anchor` an ihrem Shot, Zaehler holen ihre Zeitpunkte ueber
     `ticks_from` aus `clips.json` (beides in `shorts/README.md`). Dann stimmen sie auch, wenn Schnitte wandern.
   - Ein Zaehler zeigt genau die Wiederholungen, die der Shot zeigt. Soll eine kleinere Zahl stehen, endet der
     Shot nach dieser Wiederholung. Nach der letzten Wiederholung bleibt der Zaehler noch kurz stehen.
   - Mit Stimme: Bild zeigt, wovon die Zeile gerade spricht.
3. Mit Musik: `node scripts/shorts/music.mjs <projekt>` (waehlt die Stelle im Track, sperrt sie und legt die
   Schnitte auf den Beat).
4. `node scripts/shorts/check.mjs <projekt>`: Fehler beheben (EDL aendern, nicht die Regel), bis keine Fehler bleiben.
   Warnungen bewusst entscheiden. Warnungen zu Zaehlern (`count_mismatch`, `ticks_cut`, `ticks_extra`,
   `last_tick`) nicht stehen lassen: sie bedeuten, dass Zahl und Bild nicht zusammenpassen oder die Endzahl
   nicht lesbar ist.
5. Mit Stimme: `edit/script.md` schreiben (Abschnitt `## Sprechtext`, Zeilen `- [start] Text`, siehe `shorts/README.md`)
   und die Zeichenzahl nennen.
6. **Stopp.** Zeig `edit/plan.md`, das Skript und zwei, drei Kontaktboegen. Nenne den Musik-Track und deine
   Zaehlung je Uebung. Weicht sie von genannten Zahlen ab, frag jetzt, welche Zahl gezeigt werden soll.
   Warte auf Ok oder Korrekturen.

## 3. Bauen

1. Musik: `node scripts/shorts/music.mjs <projekt>` noch einmal, falls sich der Schnitt nach dem Plan geaendert hat.
   Die Musikstelle bleibt gesperrt (`edl.audio.music.locked`); eine andere Stelle gibt es nur mit `--rewindow`.
2. Stimme: `node scripts/shorts/voice.mjs <projekt>` (ElevenLabs, nur die Stimme aus `shorts/config.json`) oder
   `node scripts/shorts/voice.mjs <projekt> --own inputs/voice/<datei> --at 0.1`. Danach
   `node scripts/shorts/captions.mjs <projekt>`.
3. Soundeffekte sparsam: ein leiser Whoosh vor echten Szenenwechseln und ins Outro, aus `resources/sfx/`.
4. `node scripts/shorts/check.mjs <projekt>` erneut (rechnet Grafiken, Soundeffekte und Zaehler neu aus).
5. `node scripts/shorts/build.mjs <projekt> segments`, dann `mix`, dann `compose`.
   Meldet compose einen Platzierungsfehler: Zoom oder Mitte des Shots aendern oder Zone wechseln, nie die Person verdecken.
6. `node scripts/shorts/build.mjs <projekt> preview` fuer einen schnellen Blick, dann `final`.

## 4. Pruefen und abgeben

1. `node scripts/shorts/verify.mjs <projekt> projects/<projekt>/exports/<name>_final.mp4 --final`.
2. Jeden Bildstreifen in `edit/verify/` ansehen: Gesicht und Bewegung im Bild, keine Grafik ueber Kopf oder Rumpf,
   Text lesbar und nicht abgeschnitten, nichts in der Plattform-Oberflaeche (oben, unten, rechts), Outro sitzt.
   Bei Zaehlern mitzaehlen: Laeuft im Bild eine Wiederholung, die der Zaehler nicht zeigt, oder ist die Endzahl
   nicht zu lesen, ist das ein Fehler. Hoechstens drei Korrekturrunden, dann ehrlich berichten.
3. `edit/post_draft.json` schreiben und `node scripts/shorts/package.mjs <projekt>` -> `exports/post.md`.
4. `PROJECT.md` aktualisieren (was gerendert wurde, wo, was offen ist). Dem Menschen das Video zeigen
   (`exports/<name>_720p.mp4` ist die kleine Handy-Kopie) und `post.md`.

## Feedback

Nur die betroffenen Teile aendern und neu bauen. Unveraenderte Shots und Sprechzeilen kommen aus dem Zwischenspeicher.
Nach **jeder** Aenderung zum Schluss `verify.mjs --final` und die Bildstreifen der geaenderten Stelle ansehen.

| Geaendert | Neu ausfuehren |
|---|---|
| Shot-Reihenfolge, In/Out, Tempo | music, check, (voice, captions wenn Zeiten wandern), build segments/mix/compose/final, verify |
| nur Zoom oder Mitte | check, build segments, compose, final, verify |
| Sprechtext | voice, captions, check, build mix, compose, final, verify |
| Grafik-Text oder -Zeit (`anchor`, `offset`, `dur`) | check, build compose, final, verify |
| Musik-Track | music (waehlt die Stelle neu), check, build mix, final, verify |
| andere Stelle im selben Track | music --rewindow, check, build mix, final, verify |

- Die Musikstelle ist gesperrt: Wird der Schnitt kuerzer oder laenger, bleibt die Musik darunter dieselbe.
- "Die Karte soll spaeter kommen": `anchor.offset` erhoehen. Ihr Ende bleibt am Schnitt. Soll sie gleich lang
  stehen und ragt dadurch in den naechsten Shot, braucht sie auch dort einen freien Platz; meldet `check.mjs`
  "kein freier Platz", lass das Ende am Schnitt und sag dazu, dass die Karte kuerzer steht.
- Aendert sich ein Shot unter einem Zaehler, rechnet `check.mjs` die Zeitpunkte neu aus; auf die Zaehler-Warnungen achten.

"Ab jetzt immer" oder "merk dir das" -> Eintrag in `brand/preferences.md` (Datum, Regel, Anlass). Eine Korrektur
an einem Short bleibt in dessen `PROJECT.md`.

## Fremdes Material

Siehe Skill `shortform-sources`: Pexels-Suche, Vorschaubilder ansehen, laden ohne Ton, Lizenz in
`edit/broll_licenses.json`, danach `intake.mjs` erneut.
