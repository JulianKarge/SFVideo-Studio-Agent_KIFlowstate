# Shorts-Erweiterung fuer dein Video-Studio (Teil 2)

Diese Erweiterung macht aus deinem Video-Studio aus Teil 1 eine Shorts-Maschine. Du legst Clips in einen
Ordner, sprichst eine Sprachnachricht ein ("mach mir ein Short aus meinem Training, 30 Sekunden, mit Musik"),
und dein Agent baut daraus ein fertiges 9:16-Short: Schnitt auf den Beat, Zooms und Zeitraffer, Grafiken
neben der Person, Untertitel, optional deine Stimme, Selbstpruefung und ein Posting-Paket.

Du bleibst der Inhalt. Die Maschine nimmt dir den Schnitt ab, nicht die Idee.

## Schnellstart

Den Text aus [SHORTFORM-PROMPT.md](SHORTFORM-PROMPT.md) in Claude Code oder Codex einfuegen, im Ordner deines
Studios aus Teil 1. Oder von Hand:

```bash
git clone https://github.com/JulianKarge/SFVideo-Studio-Agent_KIFlowstate.git .shortform-pack
node .shortform-pack/install.mjs .
node .shortform-pack/install.mjs . --apply
node scripts/build-tokens.mjs
node scripts/shorts/doctor.mjs
```

Voraussetzungen: das Studio aus Teil 1 (github.com/JulianKarge/LFVideo-Studio-Agent_KIFlowstate), Node.js 22
oder neuer, FFmpeg. Keine weiteren Pakete.

## Was installiert wird

```
.claude/skills/ und .agents/skills/
  shortform/            vom Ordner zum fertigen Short
  shortform-setup/      einmalig einrichten: Stimme, Musik, Format, Vorlagen
  shortform-sources/    fremdes Material (Pexels), Musik und Rechte
scripts/shorts/
  doctor.mjs            kann das Studio Shorts bauen?
  intake.mjs            Clips messen, Sprachnachricht transkribieren
  sheets.mjs            Kontaktboegen, damit der Agent das Material wirklich ansieht
  check.mjs             Schnittliste pruefen, Klartext-Plan schreiben
  music.mjs             Tempo erkennen, Schnitte auf den Beat legen
  voice.mjs             ElevenLabs-Stimme oder eigene Aufnahme
  captions.mjs          Untertitel im Sprechrhythmus
  build.mjs             schneiden, mischen (-14 LUFS), Hyperframes-Komposition, rendern
  verify.mjs            Selbstpruefung: Format, Lautheit, Bildstreifen um jeden Schnitt
  broll.mjs             Pexels-Videos suchen und lizenzsauber laden (ohne Ton)
  package.mjs           Titel, Beschreibung, Hashtags, Lizenzen
shorts/
  config.example.json   Sprache, Format, Stimme, Outro
  formats/              sport, tutorial, news: Vokabular, Tempo, Grafiken, Fragen
  _template/            neues Short-Projekt
  README.md             Aufbau der Dateien, die der Agent schreibt
library/short-*/        sechs Vorlagen in deiner Marke: Hook, Karte, Zaehler, Punkte, Untertitel, Outro
resources/music/catalog.json   Musik nur mit Lizenzeintrag
resources/sfx/          zwei selbst erzeugte Soundeffekte (whoosh, pop)
```

## Wie es arbeitet

Der Agent ist das Gehirn, die Skripte sind Werkzeuge. Der Agent schaut sich jedes Clip-Material an
(Kontaktboegen), beschreibt es (`clips.json`), plant den Schnitt (`edl.json`) und zeigt dir den Plan in Klartext,
bevor er etwas baut. Die Skripte messen, pruefen Regeln (Hook am Anfang, Zoom-Grenzen je Aufloesung, Zeitlupe nur
bei 60 fps, keine Grafik ueber Kopf oder Rumpf, nichts in der Plattform-Oberflaeche) und bauen das Video
deterministisch. Gerendert wird lokal mit Hyperframes, also kostenlos.

Kosten entstehen nur, wenn du sie einschaltest: ElevenLabs (Stimme pro Zeichen, Transkription pro Minute).
Pexels ist kostenlos. Ohne ElevenLabs transkribiert `hyperframes transcribe` lokal (laedt beim ersten Mal ein
Whisper-Modell).

## Formate

Ein Format ist eine JSON-Datei in `shorts/formats/`: welche Inhalte es gibt, wie schnell geschnitten wird,
welche Grafiken erlaubt sind, welche Fragen der Agent stellt. `sport` fuer Training und Compilations, `tutorial`
fuer Tipps und Erklaerungen, `news` fuer Meldungen in eigenen Worten. Ein eigenes Format ist eine Kopie mit
anderen Werten, kein Code.

## Rechte, kurz

- Musik nur mit Lizenzzeile in `resources/music/catalog.json`. Plattform-Musik gehoert nicht in den Pool.
- Fremde Videos nur ueber Pexels (`broll.mjs`), ohne Tonspur, mit Lizenz im Posting-Paket.
- Nachrichten in eigenen Worten, nie Artikeltexte oder Agenturbilder.

## Lizenz

MIT, siehe [LICENSE](LICENSE). Drittanbieter siehe [LICENSES.md](LICENSES.md).
