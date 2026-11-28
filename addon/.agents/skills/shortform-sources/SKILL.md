---
name: shortform-sources
description: Fremdes Videomaterial fuer Shorts lizenzsauber holen (Pexels-API) und Quellen, Musik und Rechte pruefen. Greift bei "such mir B-Roll", "Hintergrundvideo zu <Thema>", "mir fehlt ein Bild fuer diese Stelle", News-Shorts oder wenn ein Short fremdes Material, fremde Musik oder fremde Texte nutzen soll.
---

# Fremdes Material, Musik und Rechte

## Pexels-Videos

1. Suchbegriffe auf Englisch, konkret und bildhaft ("gym chalk hands close up", nicht "motivation").
2. `node scripts/shorts/broll.mjs search <projekt> "<begriff>" --n 8` schreibt Kandidaten und Vorschaubilder
   (`edit/broll_previews/`). Alle Vorschaubilder ansehen, passende nach Inhalt, Licht und Farbe waehlen.
3. `node scripts/shorts/broll.mjs get <projekt> <id> [<id> ...]` laedt Hochkant-Dateien ohne Tonspur nach
   `inputs/broll/` und schreibt Fotograf, Link und Lizenz nach `edit/broll_licenses.json`.
4. `node scripts/shorts/intake.mjs <projekt>` erneut, dann wie eigene Clips in `clips.json` beschreiben.
5. `package.mjs` schreibt die Quellen ins Posting-Paket. Pexels verlangt keine Namensnennung, sie ist aber gute Praxis.

Grenzen: 200 Anfragen pro Stunde. Erkennbare Personen und Marken aus Stock-Material nie so zeigen, als wuerden
sie etwas empfehlen. Kein Material aus YouTube, TikTok, Instagram, Nachrichtenseiten oder Bildagenturen
(Getty, dpa, AP, AFP): deren Bedingungen verbieten die Nutzung in eigenen Videos, auch als Bildschirmaufnahme.

## Musik

Nur aus `resources/music/` mit Eintrag in `catalog.json` oder aus `inputs/music/` mit Lizenznachweis im Projekt.
Nie Musik herunterladen, nie Plattform-Musik einbauen, nie einen Track ohne Lizenzzeile benutzen. Steht in der
Tonspur eines Stock-Clips Musik, bleibt sie draussen (broll.mjs entfernt den Ton).

## Nachrichten und fremde Texte

Fakten einer Meldung sind frei, ihre Formulierung nicht: in eigenen Worten zusammenfassen, nie Artikeltext
vorlesen oder als Bild zeigen. Quelle und Datum pruefen und im Posting-Paket nennen. Zahlen, Namen und Zitate
nur, wenn sie in der Quelle stehen.

## KI-erzeugtes Material

Nur mit Modellen, deren Lizenz kommerzielle Nutzung erlaubt, und nur auf ausdruecklichen Auftrag (kostet meist
Geld oder Kontingent, vorher nennen). Im Posting-Paket als KI-erzeugt markieren, wenn die Plattform es verlangt.
