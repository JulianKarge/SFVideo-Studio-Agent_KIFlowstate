# Shortform-Prompt (Teil 2)

Kopiere den Text unten in eine neue Claude-Code- oder Codex-Sitzung, am besten im Ordner deines Video-Studios
aus Teil 1. In einem leeren Ordner holt sich der Agent zuerst das Studio aus Teil 1 und danach die Shorts-Erweiterung.

<!-- TODO(release): Link zur Website-Seite mit der Prompt-Karte eintragen. -->

```text
Erweitere mein Video-Studio um eine Shorts-Maschine: Ich lege Clips in einen Ordner, sage per
Sprachnachricht oder kurzem Text, was ich will, und du baust daraus ein fertiges Hochformat-Short
mit Schnitt, Musik, Grafiken, Untertiteln und optional meiner Stimme.

0. Studio finden: Liegt hier eine AGENTS.md mit brand/tokens.json, ist das mein Studio aus Teil 1.
   Ist der Ordner leer, klone zuerst Teil 1 hierher:
   git clone https://github.com/JulianKarge/LFVideo-Studio-Agent_KIFlowstate.git .
   und fuehre aus dessen ONBOARDING-PROMPT.md nur die Skills studio-setup und brand-interview aus.
   Ueberschreibe keine vorhandenen Dateien.

1. Erweiterung holen und installieren:
   git clone https://github.com/JulianKarge/SFVideo-Studio-Agent_KIFlowstate.git .shortform-pack
   node .shortform-pack/install.mjs .            (zeigt nur, was passiert)
   node .shortform-pack/install.mjs . --apply    (installiert, ueberschreibt nichts)
   Danach node scripts/build-tokens.mjs. Lies AGENTS.md neu und die Skills unter
   .claude/skills/shortform*/SKILL.md (fuer Codex .agents/skills/).

2. Skill shortform-setup: node scripts/shorts/doctor.mjs, dann frag mich in einem Block nach
   Sprache und Anrede, Standardformat (sport, tutorial, news oder ein eigenes), Outro-Text und
   Stimme (meine eigenen Aufnahmen, eine ElevenLabs-Stimme oder keine). Schluessel trage ich selbst
   in .env ein, nie im Chat. Erklaere vorher, was ElevenLabs und Pexels kosten oder nicht kosten.
   Hilf mir, zwei, drei lizenzfreie Musiktracks mit Lizenzzeile in resources/music/catalog.json
   einzutragen. Rendere die sechs Shorts-Vorlagen in meiner Marke und zeig sie als Kontaktbogen.

3. Erstes Short mit dem Skill shortform: Leg projects/<datum>_<name>/ aus shorts/_template an und
   sag mir, wohin ich Clips und meine Sprachnachricht (brief.m4a) legen soll. Dann: intake,
   Kontaktboegen ansehen, clips.json und edl.json schreiben,
   Musik waehlen und die Schnitte auf den Beat legen, check.mjs, und zeig mir den Plan
   (edit/plan.md) bevor du schneidest. Nach meinem Ok: Stimme, Untertitel, bauen, mit verify.mjs
   pruefen, jeden Bildstreifen ansehen, Posting-Paket schreiben.

4. Speichere nur Regeln, die ich ausdruecklich fuer immer will, in brand/preferences.md.
   Korrekturen an einem Short bleiben in dessen PROJECT.md.

Frag nur nach Dingen, die das Ergebnis wesentlich veraendern. Behaupte keine Installation,
Verbindung oder Pruefung, die du nicht ausgefuehrt hast. Nutze nur Musik mit Lizenzeintrag und
fremdes Videomaterial nur ueber Pexels. Beginne jetzt mit Schritt 0.
```
