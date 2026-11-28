---
name: shortform-setup
description: Shorts-Erweiterung einmalig einrichten oder pruefen - Werkzeug-Check, shorts/config.json (Sprache, Standardformat, Outro-Text), Stimme (ElevenLabs-Stimme waehlen oder eigene Aufnahmen), Musik-Pool mit Lizenzen, Pexels-Schluessel, die sechs Shorts-Vorlagen in der eigenen Marke rendern und freigeben. Greift bei "Shorts einrichten", "Shorts-Setup", nach der Installation des Pakets oder wenn doctor.mjs etwas als fehlend meldet.
---

# Shortform-Setup

Voraussetzung: ein Studio aus Teil 1 (AGENTS.md, brand/tokens.json, scripts/render.mjs). Fehlt das, zuerst den
Onboarding-Prompt von Teil 1 abarbeiten.

1. **Check.** `node scripts/shorts/doctor.mjs`. Fehlendes erklaeren, Installationsbefehle zeigen, nichts
   systemweit installieren ohne Ok.
2. **Konfiguration.** Der Installer hat `shorts/config.json` schon aus der Vorlage angelegt. Nicht neu kopieren,
   sondern die vorhandene Datei anpassen. Mit dem Menschen in einem Block klaeren, jeweils mit Vorschlag:
   - Sprache der Shorts und Anrede (du/Sie).
   - Standardformat: `sport`, `tutorial` oder `news` (Dateien in `shorts/formats/`). Passt keins, ein eigenes Format
     als Kopie anlegen und Vokabular, Tempo, Grafiken und Fragen anpassen.
   - Text im Outro (Aufforderung, hoechstens fuenf Woerter) oder kein Outro.
3. **Stimme.** Drei Wege, alle gleichwertig:
   - Eigene Aufnahme je Short (Datei in `inputs/voice/`), kein Konto noetig.
   - ElevenLabs: Schluessel steht nur in `.env` (`ELEVENLABS_API_KEY`), traegt der Mensch selbst ein. Stimme waehlen
     (eigene geklonte Stimme oder eine aus der Bibliothek). Einen Klon legt nur der Mensch an, in seinem Konto.
     `voice_id` und `voice_name` in `shorts/config.json`, dann `node scripts/shorts/voice.mjs <projekt> --check`
     oder `node scripts/shorts/doctor.mjs --voice`. Kosten: Zeichen pro Sprechtext, vorher nennen.
   - Keine Stimme: Musik-Shorts mit Text-Grafiken. In `shorts/config.json` dann `voice.provider` auf `"none"`
     setzen und `voice_id` leer lassen.
4. **Musik.** Tracks nach `resources/music/`, jeder mit Eintrag in `resources/music/catalog.json` (Quelle, Lizenz,
   Stimmung). Nur Musik, die fuer monetarisierte Videos frei ist. Plattform-Musik (TikTok, Instagram) gehoert nicht
   in den Pool: sie bricht beim Weiterposten und ist fuer Kanaele mit Werbung meist nicht erlaubt.
5. **Fremdes Material (optional).** Kostenloser Pexels-Schluessel von pexels.com/api, Mensch traegt
   `PEXELS_API_KEY` in `.env` ein. Test: eine Suche mit `broll.mjs search`.
6. **Vorlagen.** Die sechs Shorts-Vorlagen tragen die Marke automatisch. `node scripts/build-tokens.mjs`, dann
   `node scripts/shorts/templates-sheet.mjs` (rendert alle sechs und baut `library/shorts-vorlagen.png`). Den Bogen
   ansehen und zeigen, Feedback einarbeiten (nur in `library/<id>/compositions/block.html`), danach mit
   `--no-render` nur den Bogen neu bauen oder ohne Flag alles neu rendern. Erst wenn der Mensch eine Vorlage
   freigibt, in `library/index.json` `status` auf `approved` und `approved_on` auf das Datum setzen.
7. **Abschluss.** In `PROJECT.md` des Studios (oder `STATUS.md`) festhalten: Stimme, Format, Musik-Pool, Vorlagen-Status.
   Dann zum ersten Short: Skill `shortform`.
