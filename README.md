# LED Wall Kalibrator

Deutsch · [English](README.en.md)

LED Wall Kalibrator gleicht ein einzelnes Panel (Kabinett oder Modul) einer LED-Wand an seine Nachbarn an, auf macOS und Windows. Gemessen wird mit RAW-Fotos einer normalen Systemkamera: je ein Foto mit rotem, grünem und blauem Testbild, das Panel und seine Nachbarn werden im Foto markiert. Die App vergleicht die Helligkeit je Grundfarbe direkt auf den Sensordaten und gibt die neuen Werte für Rot, Grün und Blau aus, die in der Software des LED-Controllers (z. B. NovaStar VMP) eingetragen werden.

![Ergebnis](docs/screenshots/03-ergebnis.png)

> Beta: LED Wall Kalibrator ist [mit KI entwickelt](#mit-ki-entwickelt) und bisher mit künstlichen Aufnahmen und echten RAW-Dateien getestet, an einer echten LED-Wand aber noch nicht. Fehler und Lücken sind wahrscheinlich, siehe [Funktionsumfang und Grenzen](#funktionsumfang-und-grenzen). Wenn es trotzdem jemandem bei einem eigenen Projekt weiterhilft, freue ich mich.

Herunterladen: [macOS (.dmg, auf der Seite der neuesten Version)](https://github.com/BenjaminJMueller/led-wall-kalibrator/releases/latest) · [Windows, Installer (.exe)](https://github.com/BenjaminJMueller/led-wall-kalibrator/releases/latest/download/LED-Wall-Kalibrator-Setup.exe) · [Windows, ohne Installation (.exe)](https://github.com/BenjaminJMueller/led-wall-kalibrator/releases/latest/download/LED-Wall-Kalibrator-Portable.exe) · [Hinweise zur Installation](#installation)

## Hintergrund

LED Wall Kalibrator ist im Rahmen der Lehre entstanden. Anlass war eine LED-Wand mit NovaStar-Steuerung (Controller KU20, Software VMP), bei der ein einzelnes Kabinett in Helligkeit und Farbe nicht mehr zu den Nachbarn passte. Mit dem Auge fällt so ein Unterschied sofort auf, beim Nachregeln von Hand aber kaum: Ob ein Panel im Rot 3 % oder 6 % zu hell ist, lässt sich nicht schätzen, und nach jeder Änderung sieht die Wand wieder etwas anders aus.

Die Kalibrierdaten eines Kabinetts liegen auf seiner Empfangskarte und oft zusätzlich im Speicher jedes Moduls. Vor jeder Messung lohnt es sich deshalb, diese Daten in VMP neu zu laden. Passt das Panel danach immer noch nicht, etwa nach einem Modultausch oder durch Alterung, hilft nur Angleichen.

## Bestehende Werkzeuge

Für die Kalibrierung von LED-Wänden gibt es etablierte Systeme, unter anderem:

- NovaStar NovaCLB und CalCube: Kalibrierung Punkt für Punkt mit Messkamera, an USB-Dongle und Lizenz gebunden, unterstützte Kameras sind bestimmte Canon-Modelle bzw. NovaStars eigene Caliris-Kameras
- Colorlight und Linsn bieten vergleichbare Systeme für ihre eigenen Controller
- Kalibrierung als Dienstleistung durch den Hersteller oder Händler der Panels
- Colorimeter und Spektrometer (z. B. Calibrite, Konica Minolta, Klein) als Spotmessung für Leuchtdichte und Farbort
- Netflix OpenVPCal für den Abgleich von Kamera und LED-Wand in der virtuellen Produktion, nicht für die Gleichmäßigkeit einzelner Panels

## Warum ein eigenes Werkzeug

Für ein einzelnes Panel, das nicht passt, ist eine vollständige Punkt-für-Punkt-Kalibrierung überdimensioniert und ohne Lizenz und passende Kamera nicht machbar. Das Koeffizientenformat von NovaStar ist nicht offen dokumentiert, eigene Korrekturdaten pro Pixel lassen sich nicht einspielen. Was VMP aber kann: Rot, Grün und Blau je Kabinett oder Modul anpassen. Dafür braucht es nur drei gut gemessene Zahlen.

Daraus ergaben sich die Anforderungen an dieses Werkzeug:

- Messung mit einer Kamera, die ohnehin da ist (z. B. Sony Alpha 7R), direkt aus der RAW-Datei, ohne Entwicklung in einem Bildprogramm
- je Grundfarbe getrennt messen, weil VMP je Grundfarbe korrigiert
- Panel gegen Nachbarn vergleichen statt absolute Werte zu messen, damit Belichtung und Kamera keine Rolle spielen
- Vignettierung des Objektivs und Blickwinkel berücksichtigen, weil die Nachbarn nicht in der Bildmitte liegen
- als Ergebnis die Werte zum Eintragen, mit Kontrollmessung danach
- lauffähig auf einem normalen Rechner unter macOS und Windows, verständlich auch für Studierende ohne Vorerfahrung

## Technischer Ansatz

### RAW-Daten

Die RAW-Datei wird mit [LibRaw](https://www.libraw.org/) gelesen (als WebAssembly, [libraw-wasm](https://github.com/ybouane/LibRaw-Wasm)). Verwendet wird das unveränderte Bayer-Mosaik des Sensors: Schwarzwert abziehen, durch den Weißpunkt teilen, die Pixel je Farbfilter (R, G, B) getrennt mitteln. Kein Demosaicing, kein Weißabgleich, keine Tonwertkurve, keine Objektivkorrektur. Jeder Wert ist damit proportional zum Licht auf dem Sensor. Das Bild wird dabei in Blöcke zusammengefasst (bei 61 Megapixeln 6 × 6 Sensorpixel), der Mittelwert über ein Panel bleibt derselbe. Übersteuerte Pixel werden je Block gezählt und gemeldet. Unterstützt sind alle Formate, die LibRaw liest, darunter Sony ARW (auch komprimiert), DNG, Canon CR2/CR3 und Nikon NEF. Sensoren ohne Bayer-Muster (Fujifilm X-Trans) werden nicht unterstützt.

### Messung

Panels werden als Viereck markiert, auch perspektivisch verzerrt. Gemessen wird nur das Innere, ein einstellbarer Rand (Standard 15 %) mit Fugen und Kanten bleibt außen vor. Eine ganze Wand lässt sich als ein Viereck markieren und in Spalten und Zeilen teilen, die Kabinette ergeben sich daraus über eine projektive Abbildung. Ein Foto mit schwarzem Testbild erfasst Restlicht und Reflexionen und wird abgezogen.

Für jede Grundfarbe zählt der passende Kamerakanal (rotes Testbild, roter Kanal). Die Referenz ist der Median der Referenz-Panels, das Ziel wird dazu ins Verhältnis gesetzt. Neuer Wert = jetziger Wert / Verhältnis. Weil sich LED-Kanäle nur absenken lassen, rechnet die App bei einem zu dunklen Panel aus, um wie viel stattdessen die übrigen Panels in diesem Kanal abgesenkt werden müssten. Abweichungen unter 0,5 % bleiben unverändert. Weichen die Nebenkanäle (etwa Grün im roten Testbild) beim Ziel anders ab als bei den Referenzen, deutet das auf einen anderen Farbort hin, und die App weist darauf hin.

### Vignettierung

Objektive werden zum Bildrand dunkler, LEDs strahlen schräg weniger ab. Beides zusammen kann ein paar Prozent ausmachen, also so viel wie der Unterschied, der gemessen werden soll. Drei Wege:

- Schätzen (Standard): Bei mindestens 6 Referenz-Panels in unterschiedlichem Abstand zur Bildmitte wird ein Abfall der Form exp(k₁r² + k₂r⁴) angepasst, robust gewichtet, damit ein auffälliges Panel die Schätzung nicht verzieht.
- Flat-Field: eine Aufnahme einer gleichmäßig hellen Fläche mit demselben Objektiv, derselben Blende und Brennweite, etwa durch ein Opalglas oder einen Diffusor vor dem Objektiv. Sie wird geglättet und herausgerechnet.
- Aus: Dann sollten Ziel und Referenzen nahe der Bildmitte liegen. Die App warnt, wenn Panels weit außen liegen.

## Arbeitsablauf

Die App führt in vier Schritten durch die Messung, oben in der Mitte umschaltbar. Links stehen die Kamerastandorte mit ihren Fotos, in der Mitte das Foto, rechts die Einstellungen des jeweiligen Schritts. Erklärungen zu einzelnen Einstellungen stehen hinter den Info-Symbolen (i).

### 1. Aufnehmen

Die App zeigt auf einem gewählten Bildschirmausgang ein Testbild in voller Fläche: Rot, Grün, Blau, Weiß oder Schwarz, Stufe einstellbar (Standard 100 %). Dieser Ausgang ist der, der zum LED-Controller geht. Alternativ geht das Testbild des Controllers selbst (in VMP). Beides läuft durch dieselbe Korrektur der Empfangskarten. Im Testbild-Fenster wechseln die Tasten R, G, B, W und K die Farbe, Esc schließt es.

Für jedes Testbild ein RAW-Foto, alle mit denselben Einstellungen:

- Modus M, ISO 100, Blende f/8, Weißabgleich fest, kein JPEG, keine Bildprofile, Objektivkorrekturen aus
- Belichtungszeit 1/30 s oder länger, ein Vielfaches der Bildwiederholung der LEDs, sonst entstehen Streifen; mechanischer Verschluss statt elektronischem
- Stativ, frontal, das Ziel-Panel in der Bildmitte, Nachbarn links und rechts ähnlich weit von der Mitte; leicht unscharf stellen gegen Moiré
- Raum abdunkeln, die Wand etwa 30 Minuten warm laufen lassen
- nicht übersteuern: im Histogramm muss rechts Luft bleiben

<p>
  <img src="docs/screenshots/01-aufnehmen.png" width="49%" alt="Aufnehmen">
  <img src="docs/screenshots/02-markieren.png" width="49%" alt="Markieren">
</p>

### 2. Markieren

RAW-Fotos laden oder ins Fenster ziehen. Steht die Farbe im Dateinamen (*rot*, *gruen*, *blau*, *weiss*, *schwarz* oder *R*, *G*, *B*, *W*, *K*), wird sie erkannt, sonst werden die Fotos der Reihe nach Rot, Grün, Blau, Weiß und Schwarz zugeordnet. Zu jedem Foto zeigt die App Kamera, ISO, Zeit, Blende und die Aussteuerung.

Mit den Werkzeugen oben rechts im Foto wird markiert: *Ziel* (Z) für das Panel, das nicht passt, *Referenz* (N) für die Nachbarn, *Wand* (W) für alle Kabinette auf einmal. Die Ecken lassen sich einzeln an die Fugen ziehen. Bei der Wand folgen die Kabinette perspektivisch, das Raster (Spalten × Zeilen) wird rechts eingestellt. Jedes Panel ist *Ziel*, *Referenz* oder *Aus*. Mehrere Kamerastandorte sind möglich, etwa ein Foto je Panel in der Bildmitte. Panels mit gleichem Namen werden über alle Standorte zusammengefasst.

### 3. Ergebnis

Für jedes Ziel-Panel die Abweichung je Grundfarbe, der jetzt eingestellte Wert (aus VMP übernehmen, Standard 100 %) und der neue Wert. Die Ansicht *Abweichung* färbt jedes Panel nach seiner Abweichung von der Referenz ein, so fällt auch ein zweites auffälliges Panel auf. Die App listet solche Panels zusätzlich auf. Darunter Hinweise zur Messung: unterschiedliche Belichtung, Übersteuerung, zu wenig Signal, Streuung der Referenzen, Farbton. Die Werte lassen sich kopieren oder als Bericht (CSV oder Text) speichern. Die Einheit ist Prozent oder 0 bis 255, je nachdem, wie VMP die Werte anzeigt.

<p>
  <img src="docs/screenshots/03-abweichung.png" width="49%" alt="Abweichung">
  <img src="docs/screenshots/04-kontrolle.png" width="49%" alt="Kontrolle">
</p>

### 4. Kontrolle

Die neuen Werte werden in VMP eingetragen (für das Kabinett oder Modul des Ziel-Panels, unter *Correction → Modules*), dann gespeichert bzw. an die Empfangskarte gesendet. *Kontrollmessung* übernimmt Standorte und Panels in eine neue Runde, die eingetragenen Werte gelten dort als jetziger Stand. Nach neuen Fotos mit denselben Einstellungen zeigt der Verlauf, was von der Abweichung übrig ist. Ziel sind etwa 1 % je Grundfarbe.

Messungen werden automatisch gesichert und lassen sich als Datei speichern (*.ledcal.json*, die RAW-Dateien bleiben an ihrem Ort). Alle Schritte lassen sich rückgängig machen. Eine Einführung erklärt beim ersten Start die Schritte und bietet eine Demo an: eine künstliche Wand aus 6 × 2 Kabinetten, bei der ein Kabinett im Rot 6 % zu hell und im Blau 3 % zu dunkel ist. Sie lässt sich jederzeit über *Hilfe* (?) wieder öffnen. Die Oberfläche ist auf Deutsch, Englisch lässt sich im Menü *Ansicht → Sprache* oder unter *Hilfe* umstellen.

![Wand als Raster](docs/screenshots/05-wand-raster.png)

## Funktionsumfang und Grenzen

| | |
|---|---|
| Kameras und Formate | alle RAW-Formate, die LibRaw liest, mit Bayer-Sensor, z. B. Sony ARW (unkomprimiert, verlustfrei und verlustbehaftet komprimiert), DNG, Canon CR2/CR3, Nikon NEF, Panasonic RW2, Olympus ORF. Nicht: JPEG, HEIF, TIFF, Fujifilm X-Trans. |
| Aufnahmen | je Kamerastandort Rot, Grün, Blau, optional Weiß (zur Kontrolle) und Schwarz (Restlicht wird abgezogen); beliebig viele Standorte |
| Panels | Vierecke (auch perspektivisch), Rolle Ziel, Referenz oder Aus; ganze Wand als Raster bis 40 × 20 Kabinette |
| Vignettierung | aus den Referenzen geschätzt (ab 6 Panels), per Flat-Field-Aufnahme oder aus |
| Ergebnis | Abweichung je Grundfarbe, neuer Wert in Prozent oder 0 bis 255, Absenkung der übrigen Panels, wenn das Ziel zu dunkel ist; Bericht als CSV oder Text |
| Testbild | Vollbild in Rot, Grün, Blau, Weiß, Schwarz auf einem wählbaren Bildschirm, Stufe 10 bis 100 % |
| Sprachen | Deutsch (Standard), Englisch |
| Systeme | macOS 11 oder neuer (Apple Silicon und Intel), Windows 10/11 64 Bit |

Getestet: mit künstlichen Aufnahmen (Rechnung und Oberfläche, inklusive DNG-Dateien über LibRaw) und mit einer echten Sony-ARW-Datei (Lesen, Belichtungsdaten, Übersteuerung). An einer echten LED-Wand noch nicht.

Bekannte Grenzen:

- Die Kamera misst relativ: Panel gegen Nachbarn, je Grundfarbe. Das gleicht Helligkeit und Weißpunkt an, solange die LEDs dieselbe Wellenlänge haben. Den absoluten Farbort sieht eine Kamera anders als das Auge (ihre Farbfilter entsprechen nicht dem Normalbeobachter). Hat ein Panel LEDs aus einer anderen Charge, kann es nach dem Angleichen für das Auge immer noch leicht anders aussehen. Dafür braucht es ein Colorimeter.
- Korrigiert wird nur ein ganzes Panel (Kabinett oder Modul) mit drei Werten. Flecken oder einzelne Pixel innerhalb eines Panels lassen sich so nicht ausgleichen.
- Die App schreibt keine Kalibrierdateien für den Controller. Die Werte werden von Hand in VMP eingetragen.
- Es wird angenommen, dass die Werte in VMP linear wirken (halber Wert, halbe Helligkeit). Die Kontrollmessung zeigt, ob das zutrifft.
- Gemessen wird bei voller Ansteuerung (oder der gewählten Stufe). Unterschiede, die nur in dunklen Graustufen auftreten, erfasst die Messung nicht.
- Die Mac-App ist nicht von Apple signiert und beglaubigt, beim ersten Start ist ein Umweg nötig (siehe unten).
- Die Menüpfade in VMP stammen aus dem Handbuch und sind an der echten Software noch nicht nachgeprüft.

## Installation

Ältere Stände liegen unter [Releases](https://github.com/BenjaminJMueller/led-wall-kalibrator/releases). Die Versionsnummer steht im Menü *Hilfe*.

Die Mac-App ist nicht bei Apple beglaubigt, macOS blockiert sie deshalb beim ersten Start. Ab macOS 15 die App einmal öffnen, die Meldung schließen und dann unter *Systemeinstellungen → Datenschutz & Sicherheit* ganz unten *Dennoch öffnen* klicken. Bis macOS 14 genügt Rechtsklick auf die App → *Öffnen*. Dieselbe Anleitung liegt als Bild und als *Bitte lesen* im DMG. Alternativ im Terminal einmal das hier ausführen:

```sh
xattr -dr com.apple.quarantine "/Applications/LED Wall Kalibrator.app"
```

Unter Windows meldet sich eventuell SmartScreen. Dann auf *Weitere Informationen* und *Trotzdem ausführen* klicken.

### Updates

macOS: *LED Wall Kalibrator → Nach Updates suchen …*, Windows: *Hilfe → Nach Updates suchen …*. Zusätzlich schaut die App beim Start nach, höchstens einmal am Tag, sonst gibt es keine Abfragen im Hintergrund. Gibt es eine neue Version, lädt die App sie auf Wunsch im Hintergrund, prüft die Prüfsumme und startet danach neu. Die Messung bleibt erhalten. Unter macOS muss die App dafür im Ordner *Programme* liegen und von dort gestartet werden. Die portable Windows-Version lädt Updates nur von Hand.

## Mit KI entwickelt

LED Wall Kalibrator ist mit künstlicher Intelligenz entstanden. Programmcode, Tests und Dokumentation hat [Claude Code](https://claude.com/claude-code) geschrieben, ein KI-Programmierwerkzeug von Anthropic. Von mir kommen die Idee, die Anforderungen aus der Praxis und die Vorgaben zu Aufbau und Gestaltung, die sich an [Projection Studio](https://github.com/BenjaminJMueller/projection-studio) und [Raumklang](https://github.com/BenjaminJMueller/immersive-audio-suite) orientieren.

Jede Änderung läuft durch dieselben automatischen Tests (siehe [Entwickeln](#entwickeln)). Änderungen der KI sind in der Versionsgeschichte als Co-Autor gekennzeichnet. Wer einen Fehler findet, schreibt am besten ein [Issue](https://github.com/BenjaminJMueller/led-wall-kalibrator/issues).

## Entwickeln

Mit Node.js 22:

```sh
npm install
npm start          # App starten
npm test           # Unit-Tests: RAW-Mosaik, Geometrie, Messung, Vignettierung, Gain
npm run test:e2e   # einmal komplett durch die App klicken (mit DNG-Testdateien), Screenshots landen in test-output/
npm run dist       # Installer für das eigene System bauen
```

Auf Linux ohne Bildschirm läuft der E2E-Test mit `xvfb-run -a npm run test:e2e`.

Die wichtigsten Ordner:

```
src/main/       Hauptprozess: Fenster, Testbild, Dateien, Menü, Updates
src/renderer/   Oberfläche, Fotoansicht, RAW lesen (LibRaw)
src/pattern/    Vollbild-Testbild für die LED-Wand
src/core/       RAW-Mosaik zusammenfassen, Geometrie, Messung und Auswertung, Demo-Wand
src/shared/     Messungsformat, Übersetzung, Versionen
test/           Unit-Tests, DNG-Erzeugung für Tests, E2E-Klickpfad
```

## Lizenz

[PolyForm Noncommercial 1.0.0](LICENSE): Nutzen, Verändern und Weitergeben ist für nicht-kommerzielle Zwecke erlaubt, z. B. in Lehre, Forschung, privat oder durch gemeinnützige Einrichtungen und Behörden. Kommerzielle Nutzung nur nach Absprache. LibRaw steht unter LGPL 2.1 bzw. CDDL 1.0, libraw-wasm unter ISC-Lizenz.

© 2026 Prof. Dr.-Ing. Benjamin Müller
