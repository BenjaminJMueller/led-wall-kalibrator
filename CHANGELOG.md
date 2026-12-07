# Änderungen

## 1.0.0 – 2026-12-07

Erste Version.

- **RAW-Messung**: RAW-Dateien über LibRaw (WebAssembly), Auswertung direkt auf dem Bayer-Mosaik ohne Entwicklung, Schwarzwert und Weißpunkt aus der Datei, Übersteuerung je Block, Belichtungsdaten je Foto.
- **Markieren**: Panels als Vierecke (auch perspektivisch), Rollen Ziel, Referenz und Aus, ganze Wand als Raster, mehrere Kamerastandorte.
- **Auswertung**: Verhältnis je Grundfarbe gegen den Median der Referenzen, Schwarzbild-Abzug, Vignettierung geschätzt oder per Flat-Field, neue Werte für VMP in Prozent oder 0 bis 255, Absenkung der übrigen Panels bei zu dunklem Ziel, Hinweise zu Belichtung, Streuung, Farbton und auffälligen Panels.
- **Testbild**: Vollbild in Rot, Grün, Blau, Weiß und Schwarz auf einem wählbaren Bildschirm.
- **Kontrolle**: Kontrollrunden mit Verlauf, Bericht als CSV oder Text, Werte kopieren.
- **Oberfläche**: vier Schritte, Einführung mit Demo-Wand, Hilfe mit Tastenkürzeln, Autosave, Rückgängig, Deutsch und Englisch, macOS und Windows.
- **Tests**: Unit-Tests und ein E2E-Klickpfad mit DNG-Testdateien.
