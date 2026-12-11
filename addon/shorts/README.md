# Shorts: Dateien, die der Agent schreibt

Der Agent ist das Gehirn, die Skripte in `scripts/shorts/` messen, pruefen und bauen. Vier Entscheidungsdateien
schreibt der Agent selbst nach `projects/<projekt>/edit/`. Hier steht ihr Aufbau mit Beispielen.

## brief.json: was du willst

Aus `brief.md` oder deiner Sprachnachricht `brief.m4a` (Text in `edit/brief_transcript.md`). Nur was du wirklich
gesagt hast; fehlt etwas, nimmt der Agent den Standard aus dem Format und zeigt ihn im Plan.

```json
{
  "format": "sport",
  "mode": "mix",
  "topic": "Liegestuetze 10-10-10",
  "talking_points": ["Erst Diamant, dann normal, dann breit", "drei Runden", "Pause nur zwischen den Runden"],
  "structure": { "sets": [{ "name": "Diamant", "reps": 10 }, { "name": "Normal", "reps": 10 }, { "name": "Breit", "reps": 10 }] },
  "voice": "elevenlabs",
  "music": "drive",
  "length_target": 40,
  "count": 1,
  "preferences": ["Zeitraffer beim Laufen", "nicht zu viele Zooms"],
  "open_questions": []
}
```

`mode`: `music` (nur Musik und Text), `explainer` (Stimme erklaert), `mix` (Musik plus wenige Saetze).
`voice`: `elevenlabs`, `own` (Datei in `inputs/voice/`), `none`. Zahlen (Wiederholungen, Saetze) nur aus dem
Auftrag, nie geschaetzt.

## clips.json: was im Material ist

Nach `intake.mjs` und `sheets.mjs` schaut sich der Agent jeden Kontaktbogen an und beschreibt jeden Clip.

```json
{
  "clips": [
    {
      "id": "c03",
      "subject": "Liegestuetze",
      "category": "push",
      "variant": "Diamant",
      "angle": "side",
      "distance": "medium",
      "windows": [
        { "in": 1.2, "out": 14.8, "core_box": [0.18, 0.46, 0.62, 0.22], "others_boxes": [] }
      ],
      "reps": [{ "in": 1.4, "out": 14.6, "count": 10, "ticks": [] }],
      "moments": [{ "t": 6.1, "kind": "hero_rep", "note": "tiefste Position, gut sichtbar" }],
      "quality": 4,
      "confidence": 0.8,
      "notes": ""
    }
  ]
}
```

- `windows`: nutzbare Abschnitte ohne Einrichten, Weggehen oder Wackler.
- `core_box`: Kopf und Rumpf der Hauptperson als `[x, y, b, h]` von 0 bis 1 im Quellbild, ueber das ganze Fenster
  (bei Klimmzuegen bewegt sich der Koerper). Grafiken und Untertitel bleiben davon weg.
- `reps`: je Satz ein Eintrag. `count` ist die Zahl, die du im Material gezaehlt hast, `ticks` sind die Zeitpunkte
  der Wiederholungen in Quellsekunden (der Moment, in dem die Wiederholung zaehlt: Kinn ueber der Stange, tiefster
  Punkt). Nur aus einem dichten Kontaktbogen (`sheets.mjs --clip c03 --from 1 --to 15 --fps 8`, bei Weitwinkel mit
  `--crop x,y,b,h` auf die Person). Trag **alle** Wiederholungen ein, die im Fenster zu sehen sind, nicht nur die
  aus dem Auftrag. Unsicher? `ticks` leer lassen, dann zeigt der Zaehler nur die Zahl und zaehlt nicht mit.
- `confidence` unter 0,6 landet im Plan unter "Unsicher".

## edl.json: der Schnitt

```json
{
  "format": "sport",
  "mode": "mix",
  "shots": [
    { "id": "s01", "source": "c03", "in": 6.0, "out": 7.6, "speed": 1, "role": "hook",
      "framing": { "zoom_start": 1.25, "zoom_end": 1.1, "center_start": [0.5, 0.55], "center_end": [0.5, 0.55], "ease": "outCubic" },
      "transition": "cut", "note": "tiefster Punkt zuerst" },
    { "id": "s02", "source": "c07", "in": 0.5, "out": 12.5, "speed": 6, "role": "body",
      "framing": { "zoom_start": 1, "zoom_end": 1, "center_start": [0.5, 0.5], "center_end": [0.5, 0.5], "ease": "hold" },
      "transition": "cut", "note": "Weg zum Park im Zeitraffer" },
    { "id": "s03", "source": "c03", "in": 1.0, "out": 15.0, "speed": 4, "role": "body",
      "framing": { "zoom_start": 1, "zoom_end": 1.1, "center_start": [0.5, 0.5], "center_end": [0.5, 0.5], "ease": "linear" },
      "transition": "cut", "note": "ganzer Satz im Zeitraffer" }
  ],
  "overlays": [
    { "id": "o01", "kind": "short-hook", "anchor": { "shot": "s01" }, "zone": "auto", "params": { "text": "10-10-10 Liegestuetze", "emphasis": "10-10-10" } },
    { "id": "o02", "kind": "short-label", "anchor": { "shot": "s03", "dur": 1.6 }, "zone": "auto", "params": { "kicker": "Satz 1", "title": "Diamant" } },
    { "id": "o03", "kind": "short-counter", "anchor": { "shot": "s03" }, "zone": "auto", "ticks_from": { "clip": "c03", "rep": 0 },
      "params": { "sets": [{ "name": "Diamant", "reps": 10 }, { "name": "Normal", "reps": 10 }, { "name": "Breit", "reps": 10 }], "active": 0 } },
    { "id": "o99", "kind": "short-outro", "start": 38.0, "end": 40.0, "params": {} }
  ],
  "audio": {
    "music": { "file": "resources/music/track.mp3", "start": 0, "gain_db": 0 },
    "voice": null,
    "sfx": [{ "file": "resources/sfx/whoosh.wav", "anchor": { "shot": "s03", "offset": -0.2 }, "gain_db": -12 }],
    "atmo": false
  },
  "captions": true
}
```

- `in`/`out` in Quellsekunden, `speed` aus dem Format (`4` = vierfacher Zeitraffer). Die Ausgabedauer eines Shots
  ist `(out - in) / speed`. `check.mjs` legt alles auf das 30-fps-Raster und rechnet `total_duration_s` aus.
- `framing`: `zoom` 1,0 bis zur Obergrenze der Quelle (`zoom_cap` in `intake.json`), `center` = Bildmitte als
  Anteil 0 bis 1 der Quelle. Querformat wird automatisch auf 9:16 zugeschnitten.

### Grafiken: Zeit

Eine Grafik haengt am besten an ihrem Shot, dann wandert sie mit, wenn `music.mjs` Schnitte auf den Beat legt
oder du einen Shot kuerzt. `check.mjs` und `music.mjs` rechnen daraus `start` und `end` (Sekunden der fertigen
Zeitleiste) und schreiben sie in die EDL:

| `anchor` | Bedeutung |
|---|---|
| `{ "shot": "s03" }` | vom Anfang bis zum Ende von s03 |
| `{ "shot": "s03", "dur": 1.6 }` | ab Anfang s03, 1,6 s lang |
| `{ "shot": "s03", "offset": 0.5 }` | 0,5 s nach Anfang s03 bis zu dessen Ende |
| `{ "shot": "s03", "end_shot": "s04" }` | ueber mehrere Shots, bis zum Ende von s04 |
| `{ "shot": "s03", "end_offset": 0.6 }` | bleibt 0,6 s ueber den Schnitt hinaus stehen (negativ: endet frueher) |

Ohne `anchor` gelten `start` und `end` so, wie du sie eintraegst (Beispiel o99). Soundeffekte gehen genauso:
`"anchor": { "shot": "s03", "offset": -0.2 }` statt `"t"`; `"shot": "end"` meint das Ende des Videos.
`gain_db` eines Soundeffekts wirkt auf den eingepegelten Effekt (jede Datei wird vorher auf denselben Bezugspegel
gebracht): `-12` ist leise, aber unter Musik noch zu hoeren, `-6` deutlich, `0` so laut wie die Musik.
Eine Korrektur wie "die Karte eine halbe Sekunde spaeter" ist dann `offset` plus 0,5, danach `check.mjs`.

### Grafiken: Inhalt

`params` traegt nur, was im Bild stehen soll. Was du weglaesst, bleibt leer: Die Beispieltexte der Vorlagen
(zu sehen im Vorlagen-Bogen) erscheinen nie im Short. Eine Karte ohne `sub` hat keine Unterzeile, ein Zaehler ohne
`label` und mit `sets` schreibt "Satz 2 von 3" selbst.

### Grafiken: Platz
- `zone`: `auto`, `top` oder `lower`. Die genaue Position rechnen `check.mjs` und `build.mjs` aus, sodass Kopf und
  Rumpf (`core_box`) frei bleiben und rechts und unten nichts in der Plattform-Oberflaeche liegt.
- Laufen zwei Grafiken gleichzeitig (Namenskarte und Zaehler), weichen sie einander aus: die erste in der EDL
  bekommt den ersten freien Platz, die zweite den naechsten. Reihenfolge in `overlays` = Vorrang.
- Plaetze: Karte und Zaehler oben links, oben rechts, unten links (Karte auch unten rechts, links neben den
  Knoepfen). Hook und Punkte oben ueber die volle Breite oder unten 870 px breit (Hook auch noch tiefer, kurz
  ueber dem Titelbereich), damit sie auch in Nahaufnahmen unter Kopf und Rumpf Platz finden.
- Meldet `check.mjs` "kein freier Platz": Zoom oder Mitte des Shots aendern, Zone wechseln, die Grafik kuerzer
  machen (Unterzeile weg) oder zeitlich von der anderen Grafik trennen. Nie die Person verdecken.
- Eine Grafik, die ueber einen Schnitt reicht, braucht in beiden Shots Platz. Ragt eine verschobene Karte in den
  naechsten Shot und findet dort keinen Platz, bleibt ihr Ende am Schnitt (`anchor` ohne `dur`).

### Zaehler

- `short-counter` zaehlt mit, wenn er die Wiederholungs-Zeitpunkte kennt. Trag sie nicht von Hand ein, sondern
  verweise auf `clips.json`: `"ticks_from": { "clip": "c03", "rep": 0 }` nimmt `reps[0].ticks` von c03 (Quellsekunden)
  und rechnet sie ueber Shot-Anfang und Tempo in `params.ticks` um (Sekunden ab Start der Grafik), auch ueber
  mehrere Shots desselben Clips und nach jedem `music.mjs`.
- Die Zahl im Bild muss stimmen. `check.mjs` warnt, wenn der Satz-Chip (`sets[active].reps`) eine andere Zahl nennt
  als der Zaehler zaehlt (`count_mismatch`), wenn Wiederholungen aus `clips.json` nicht in den Shots liegen
  (`ticks_cut`) oder wenn im Bild weitere Wiederholungen laufen, die nicht mitgezaehlt werden (`ticks_extra`).
- Die Endzahl muss lesbar sein: Nach der letzten Wiederholung braucht der Zaehler noch mindestens 0,4 s
  (`last_tick`). Shot etwas spaeter enden lassen oder den Zaehler mit `"end_offset": 0.6` ueber den Schnitt stehen lassen.
- Ohne `sets` zeigt der Zaehler nur Zahl und `label` (zum Beispiel den Namen der Uebung). Mit `sets` zeigt er die
  Satz-Chips; erledigte Saetze bekommen einen Haken.
- `short-points`: `params.at` = Sekunden ab Start der Grafik, wann ein Punkt erscheint (aus den Wort-Zeitmarken).

### Musik und Outro

- `audio.music.file` waehlst du **vor** dem Plan (Track aus `resources/music/` mit Katalog-Eintrag), dann nennt
  `plan.md` Titel, Lizenz und Tempo. `music.mjs` waehlt beim ersten Lauf die Stelle im Track (`start`) und sperrt
  sie mit `"locked": true`. Danach bleibt die Musik unter dem Video dieselbe, auch wenn sich die Laenge aendert.
  Neue Stelle: `node scripts/shorts/music.mjs <projekt> --rewindow`. Anderer Track: `file` aendern, die Stelle wird
  dann neu gewaehlt.
- Das Outro (`short-outro`, hoechstens 2 s) liegt ueber dem letzten Shot (Rolle `outro`). Es deckt das Bild ganz
  ab: der letzte sichtbare Moment gehoert in den Shot davor.

## script.md: der Sprechtext (nur mit Stimme)

```markdown
## Sprechtext
- [0.15] Zehn, zehn, zehn. Drei Varianten, ein Satz.
- [2.40] Erst eng, die Haende bilden eine Raute.
- [5.10] Dann schulterbreit, dann richtig breit.

## Alt-Hooks
- Der Liegestuetz-Satz, der mir die Brust gebaut hat
- ...
```

Startzeiten in Sekunden der fertigen Zeitleiste, gelegt auf die Shots, ueber die die Zeile spricht. Zahlen als
Woerter schreiben. Kurze Saetze, Ton aus `brand/voice.md` oder `brand/identity.md`.

## post_draft.json: das Posting-Paket

```json
{ "title": "10-10-10: der Liegestuetz-Satz fuer die Brust", "description": "Drei Varianten ohne Pause ...",
  "hashtags": ["#calisthenics", "#liegestuetze", "#workout"], "cover_text": "10-10-10", "post_time": "Di 18:00", "notes": "" }
```
