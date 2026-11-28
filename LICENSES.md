# Lizenzen

Diese Erweiterung buendelt keine Musik, keine Schriftdateien und kein fremdes Videomaterial. Alles Sichtbare in
den Vorlagen ist selbst erzeugt (HTML, CSS). Die zwei Soundeffekte sind selbst erzeugt.

## Eigene Dateien

- `addon/resources/sfx/whoosh.wav` und `addon/resources/sfx/pop.wav`: mit FFmpeg aus Rauschen bzw. einem Sinuston
  erzeugt (2026-11-28), Teil dieses Pakets unter MIT.

## Zur Laufzeit geladen

- Hyperframes (https://github.com/heygen-com/hyperframes), Apache-2.0, ueber `npx` in der Version, die das Studio
  aus Teil 1 in `package.json` pinnt.
- GSAP 3.14.2 (https://gsap.com/licensing/), GSAP Standard License, kostenlos auch fuer kommerzielle Nutzung,
  per CDN in jeder Komposition.
- Schriften: die des Studios aus Teil 1 (`brand/tokens.json`), von Hyperframes geladen.

## Dienste (optional, mit eigenem Konto)

- ElevenLabs (https://elevenlabs.io): Sprachausgabe und Transkription, kostenpflichtig nach Verbrauch.
  Es gelten die Bedingungen deines Kontos.
- Pexels API (https://www.pexels.com/api/): kostenlos. Inhalte unter der Pexels License
  (https://www.pexels.com/license/): kommerziell nutzbar, Namensnennung nicht Pflicht; Personen und Marken nicht
  als Werbetraeger darstellen, Inhalte nicht unveraendert weiterverkaufen.

## Musik

Liegt nicht im Paket. Jeder Track, den du in `resources/music/` legst, braucht einen Eintrag mit Quelle und
Lizenz in `resources/music/catalog.json`. Du bist fuer die Rechte deiner Musik verantwortlich.
