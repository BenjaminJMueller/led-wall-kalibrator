// Zweisprachigkeit: Deutsch ist Quelltext und Standard, Englisch wird beim Anzeigen übersetzt.
// tr(text) sucht 1. den ganzen Text, 2. Teile getrennt durch " · ", 3. eine Vorlage, in der Zahlen
// durch {0}, {1} … ersetzt sind, 4. ein paar Muster mit Namen. Unbekanntes bleibt Deutsch.

let lang = 'de';
export const LANGS = [['de', 'Deutsch'], ['en', 'English']];
export function setLang(l) { lang = l === 'en' ? 'en' : 'de'; }
export function getLang() { return lang; }
export const locale = () => (lang === 'en' ? 'en-US' : 'de-DE');

const EN = {
  // ---- Werkzeugleiste, Schritte, Seitenleiste
  'Neue Messung': 'New measurement', 'Aufnehmen': 'Capture', 'Markieren': 'Mark', 'Ergebnis': 'Result', 'Kontrolle': 'Check',
  'Arbeitsschritt': 'Step', 'Rückgängig': 'Undo', 'Wiederholen': 'Redo', 'Hilfe': 'Help', 'Messung öffnen': 'Open measurement', 'Messung speichern': 'Save measurement',
  'Testbild': 'Test pattern', 'Testbild auf der LED-Wand ein- und ausschalten': 'Turn the test pattern on the LED wall on or off',
  'Aufnahmen': 'Shots', 'Standort': 'Position', 'Standorte': 'Camera positions', 'Weiterer Kamerastandort, z. B. ein Foto je Panel in der Bildmitte': 'Another camera position, e.g. one photo per panel in the image centre',
  'Darstellung': 'Display', 'Foto': 'Photo', 'Abweichung': 'Deviation', 'Foto, aufgehellt': 'Photo, brightened', 'Abweichung jedes Panels von der Referenz, farbig': 'Deviation of each panel from the reference, colour-coded',
  'Werkzeuge': 'Tools', 'Auswählen und verschieben (V)': 'Select and move (V)', 'Auswählen': 'Select',
  'Ziel-Panel aufziehen: das Panel, das nicht passt (Z)': 'Draw the target panel: the one that does not match (Z)', 'Ziel aufziehen': 'Draw target',
  'Referenz-Panel aufziehen: Nachbarn, an die angeglichen wird (N)': 'Draw a reference panel: neighbours to match (N)', 'Referenz aufziehen': 'Draw reference',
  'Ganze Wand aufziehen und in Kabinette teilen (W)': 'Draw the whole wall and split it into cabinets (W)', 'Wand aufziehen': 'Draw wall',
  'Übersteuerte Stellen rot zeigen': 'Show clipped areas in red', 'Übersteuerung zeigen': 'Show clipping', 'Ganzes Foto zeigen (0)': 'Show whole photo (0)', 'Ganzes Foto zeigen': 'Show whole photo',
  'Inspektor': 'Inspector', 'RAW-Fotos hier ablegen': 'Drop RAW photos here', 'Die Farbe wird am Dateinamen erkannt oder der Reihe nach vergeben.': 'The colour is taken from the file name or assigned in order.',
  'Lade …': 'Loading …', 'Bearbeitet': 'Edited', 'Automatisch gesichert': 'Saved automatically', 'Gespeichert': 'Saved',
  'Nichts rückgängig zu machen': 'Nothing to undo', 'Runde': 'Round', 'Messung': 'Measurement', 'Panel': 'panel', 'Panels': 'Panels',
  'Standort entfernen': 'Remove position', 'noch kein Foto, klicken zum Laden': 'no photo yet, click to load', 'Ziel': 'Target',
  'Ziel- und Referenz-Panels markieren': 'Mark target and reference panels', 'Noch keine Fotos': 'No photos yet',
  'Rot': 'Red', 'Grün': 'Green', 'Blau': 'Blue', 'Weiß': 'White', 'Schwarz': 'Black',
  // ---- Laden
  'Konnte nicht gelesen werden': 'Could not be read', 'RAW-Foto wird gelesen …': 'Reading RAW photo …', '{0} RAW-Fotos werden gelesen …': 'Reading {0} RAW photos …',
  'Nur RAW-Dateien (z. B. ARW, DNG, CR2, NEF) lassen sich verwenden.': 'Only RAW files (e.g. ARW, DNG, CR2, NEF) can be used.',
  'RAW-Fotos laden (Rot, Grün, Blau, optional Weiß und Schwarz)': 'Load RAW photos (red, green, blue, optionally white and black)', 'RAW-Foto': 'RAW photo',
  'Flat-Field ist übersteuert. Bitte kürzer belichten.': 'The flat field is clipped. Please use a shorter exposure.',
  'Flat-Field-Aufnahme wählen (gleichmäßig helle Fläche, gleiches Objektiv und gleiche Blende)': 'Choose flat-field shot (evenly lit surface, same lens and aperture)',
  'Die Datei enthält keine Sensordaten.': 'The file contains no sensor data.',
  'Die Datei enthält kein Bayer-Mosaik (z. B. ein bereits entwickeltes Bild oder ein Foveon-Sensor). Bitte eine unveränderte RAW-Datei der Kamera verwenden.': 'The file has no Bayer mosaic (e.g. an already developed image or a Foveon sensor). Please use an unmodified RAW file from the camera.',
  'Sensoren mit X-Trans- oder Leaf-Muster werden nicht unterstützt.': 'Sensors with X-Trans or Leaf patterns are not supported.',
  'RAW-Fotos laden oder hierher ziehen\n(je ein Foto für Rot, Grün und Blau)': 'Load RAW photos or drag them here\n(one photo each for red, green and blue)',
  // ---- Standorte, Panels
  'Mindestens ein Standort bleibt.': 'At least one position remains.', 'Noch kein Ergebnis.': 'No result yet.',
  'Kontrollmessung: gleiche Standorte und Panels, neue Fotos mit denselben Einstellungen aufnehmen.': 'Check measurement: same positions and panels, take new photos with the same settings.',
  'Kein zweiter Bildschirm gefunden. Den Ausgang zur LED-Wand anschließen oder das Testbild in VMP verwenden.': 'No second display found. Connect the output to the LED wall or use the test pattern in VMP.',
  'Testbild konnte nicht geöffnet werden.': 'The test pattern could not be opened.', 'Wand': 'Wall',
  // ---- Anleitung
  'Fotos laden': 'Load photos', 'RAW-Fotos (Rot, Grün, Blau) hierher ziehen oder rechts laden.': 'Drag RAW photos (red, green, blue) here or load them on the right.',
  'Ziel markieren': 'Mark the target', 'Werkzeug „Ziel“ oben rechts wählen (Z) und das Panel aufziehen, das nicht passt. Oder mit „Wand“ (W) alle Kabinette auf einmal.': 'Pick the “Target” tool at the top right (Z) and draw over the panel that does not match. Or use “Wall” (W) for all cabinets at once.',
  'Referenzen markieren': 'Mark references', 'Werkzeug „Referenz“ (N) und die Nachbar-Panels aufziehen, an die angeglichen werden soll.': 'Pick the “Reference” tool (N) and draw over the neighbouring panels to match.',
  'Ergebnis ansehen': 'See the result', 'Rechts unter „Ergebnis“ stehen die neuen Werte für VMP.': 'The new values for VMP are on the right under “Result”.',
  'Ziel-Panel aufziehen': 'Draw the target panel', 'Ein Rechteck über das Panel ziehen, das nicht passt. Ecken danach einzeln an die Fugen schieben.': 'Drag a rectangle over the panel that does not match. Then move each corner onto the seams.',
  'Referenz-Panels aufziehen': 'Draw reference panels', 'Ein Rechteck je Nachbar-Panel. Am besten Nachbarn auf beiden Seiten, ähnlich weit von der Bildmitte.': 'One rectangle per neighbouring panel. Ideally neighbours on both sides, at a similar distance from the image centre.',
  'Ein Rechteck über alle Kabinette ziehen. Danach Ecken an die Außenkanten schieben und rechts das Raster einstellen.': 'Drag a rectangle over all cabinets. Then move the corners onto the outer edges and set the grid on the right.',
  // ---- Aufnehmen
  'Testbild auf der LED-Wand': 'Test pattern on the LED wall', 'Bildschirm': 'Display', 'Kein Bildschirm': 'No display', 'Hauptbildschirm': 'main display', 'Stufe': 'Level',
  'Der Ausgang des Rechners, der zum LED-Controller (z. B. NovaStar KU20) geht. Das Testbild füllt ihn ganz aus.': 'The computer output that feeds the LED controller (e.g. NovaStar KU20). The test pattern fills it completely.',
  '100 % ist volle Ansteuerung und hängt nicht vom Gamma ab. Weniger nur, wenn die Kamera selbst bei kurzer Zeit übersteuert.': '100 % is full drive and does not depend on gamma. Use less only if the camera clips even at a short exposure.',
  'Alternativ das Testbild im LED-Controller verwenden (VMP: Bildschirm testen). Beides läuft durch dieselbe Korrektur der Empfangskarten.': 'Alternatively use the test pattern of the LED controller (VMP: screen test). Both pass through the same receiving-card correction.',
  'Kamera und Aufnahme': 'Camera and shooting', 'RAW, manuell belichten': 'RAW, manual exposure',
  'Modus M, ISO 100, Blende f/8, Weißabgleich fest. Kein JPEG, keine Bildprofile (S-Log, HLG), Objektivkorrekturen aus.': 'Mode M, ISO 100, aperture f/8, fixed white balance. No JPEG, no picture profiles (S-Log, HLG), lens corrections off.',
  'Belichtungszeit 1/30 s oder länger': 'Shutter 1/30 s or longer',
  'Ein Vielfaches der LED-Bildwiederholung, sonst entstehen Streifen. Mechanischer Verschluss statt elektronischem. Für alle Fotos dieselbe Zeit.': 'A multiple of the LED refresh, otherwise bands appear. Mechanical instead of electronic shutter. Same time for all photos.',
  'Ziel-Panel in die Bildmitte': 'Target panel in the image centre', 'Frontal, auf Stativ, Nachbarn links und rechts ähnlich weit von der Mitte. Leicht unscharf stellen gegen Moiré.': 'Head-on, on a tripod, neighbours left and right at a similar distance from the centre. Slightly defocus against moiré.',
  'Raum abdunkeln, Wand warm laufen lassen': 'Darken the room, let the wall warm up', 'Etwa 30 Minuten vorher einschalten. Ein Foto mit schwarzem Testbild erfasst Restlicht und wird abgezogen.': 'Switch on about 30 minutes before. A photo of a black test pattern captures stray light and is subtracted.',
  'Nicht übersteuern': 'Do not clip', 'Im Histogramm muss rechts Luft bleiben, auch im hellsten Kanal. Die App warnt bei übersteuerten Pixeln.': 'Leave headroom on the right of the histogram, also in the brightest channel. The app warns about clipped pixels.',
  'Fotos': 'Photos', 'RAW-Fotos laden …': 'Load RAW photos …',
  'Je Standort ein Foto pro Testbild: Rot, Grün, Blau, dazu optional Weiß und Schwarz. Steht die Farbe im Dateinamen (z. B. „…_rot.ARW“), wird sie erkannt, sonst der Reihe nach vergeben.': 'Per position one photo per test pattern: red, green, blue, optionally white and black. If the colour is in the file name (e.g. “…_red.ARW”), it is recognised, otherwise assigned in order.',
  // ---- Markieren
  'Kein Foto': 'No photo', 'wird gelesen …': 'reading …', 'Übersteuert': 'Clipped', 'Hellster Wert': 'Brightest value', 'des Sensorbereichs': 'of the sensor range',
  'Anzeigen': 'Show', 'Ersetzen …': 'Replace …', 'Laden …': 'Load …', 'Entfernen': 'Remove',
  'Das Panel, das angeglichen wird': 'The panel to adjust', 'Referenz: daran wird angeglichen': 'Reference: what the target is matched to', 'Nicht verwenden': 'Do not use', 'Ref.': 'Ref.', 'Aus': 'Off',
  'Ziel aufziehen (Z)': 'Draw target (Z)', 'Referenz aufziehen (N)': 'Draw reference (N)', 'Wand aufziehen (W)': 'Draw wall (W)',
  'Noch keine Panels. Oben rechts im Foto ein Werkzeug wählen und aufziehen.': 'No panels yet. Pick a tool at the top right of the photo and draw.',
  'Raster': 'Grid', 'Spalten × Zeilen': 'Columns × rows', 'Spalten': 'Columns', 'Zeilen': 'Rows',
  'Ecken der Wand an die Außenkanten schieben, das Raster folgt perspektivisch.': 'Move the wall corners onto the outer edges, the grid follows in perspective.',
  'Ecken im Foto an die Fugen schieben. Entf löscht.': 'Move the corners onto the seams in the photo. Delete removes.', 'Löschen': 'Delete',
  'Gleicher Bildausschnitt wie ein anderer Standort?': 'Same framing as another position?', 'Panels übernehmen von …': 'Copy panels from …',
  'Messfläche': 'Measured area', 'Rand weglassen': 'Skip border',
  'Gemessen wird nur das Innere jedes Panels. Der Rand mit Fugen und Kanten der Nachbarn bleibt außen vor. Die gestrichelte Linie im Foto zeigt die Messfläche.': 'Only the inside of each panel is measured. The border with seams and neighbouring edges is left out. The dashed line in the photo shows the measured area.',
  // ---- Ergebnis
  'Jetzt': 'Now', 'Neu': 'New', 'jetzt': 'now', 'neu': 'new', 'nur Kontrolle': 'check only',
  'Höher geht nicht: dieses Panel bleibt, die anderen werden abgesenkt (siehe unten).': 'Cannot go higher: this panel stays, the others are lowered (see below).', 'Abweichung unter 0,5 %: so lassen.': 'Deviation below 0.5 %: leave as is.',
  'Das Panel ist in': 'The panel is too dark in', 'zu dunkel und kann nicht heller werden. Stattdessen alle anderen Panels in diesem Kanal um': 'and cannot get brighter. Instead lower all other panels in this channel by',
  'absenken (in VMP für den ganzen Bildschirm, oder für die direkten Nachbarn, wenn der Übergang dort sonst sichtbar wird).': '(in VMP for the whole screen, or for the direct neighbours if the transition would otherwise show there).',
  'Alle Grundfarben liegen innerhalb von 1 %. Das ist mit dem Auge kaum noch zu sehen.': 'All primaries are within 1 %. That is hardly visible to the eye.',
  'Weiß-Foto': 'White photo', 'Nach der Korrektur sollten alle drei nahe 0 liegen.': 'After the correction all three should be close to 0.',
  'verglichen mit': 'compared with', 'Referenz-Messungen': 'reference measurements', 'Einstellungen': 'Settings', 'Vignettierung': 'Vignetting',
  'Aus den Referenzen schätzen': 'Estimate from references', 'Flat-Field-Aufnahme': 'Flat-field shot', 'Nicht ausgleichen': 'Do not correct',
  'Objektive werden zum Rand dunkler, LEDs strahlen schräg schwächer ab. „Schätzen“ passt einen Abfall zur Bildmitte an die Referenz-Panels an (ab 6 Panels in unterschiedlichem Abstand zur Mitte, z. B. mit „Wand“). Genauer ist eine Flat-Field-Aufnahme: gleiches Objektiv, gleiche Blende und Brennweite, eine gleichmäßig helle Fläche formatfüllend, z. B. Weiß durch ein Opalglas oder Diffusor direkt vor dem Objektiv.': 'Lenses get darker towards the edge and LEDs emit less at an angle. “Estimate” fits a fall-off from the image centre to the reference panels (from 6 panels at different distances from the centre, e.g. with “Wall”). A flat-field shot is more accurate: same lens, same aperture and focal length, an evenly lit surface filling the frame, e.g. white through opal glass or a diffuser right in front of the lens.',
  'Flat-Field': 'Flat field', 'Wählen …': 'Choose …', 'Mitte': 'Centre', 'ausgesteuert': 'level',
  'Einheit in VMP': 'Unit in VMP', 'Prozent': 'Percent',
  'Wie VMP die Werte für Rot, Grün und Blau anzeigt. Die eingestellten Werte („Jetzt“) bitte aus VMP übernehmen. Standard ist 100 % bzw. 255.': 'How VMP shows the red, green and blue values. Please copy the current values (“Now”) from VMP. Default is 100 % or 255.',
  'Noch kein Ergebnis': 'No result yet', 'Fotos laden und mindestens ein Ziel- und ein Referenz-Panel markieren.': 'Load photos and mark at least one target and one reference panel.',
  'Geschätzt: zum Bildrand': 'Estimated: towards the corner', 'Mit Flat-Field ausgeglichen': 'Corrected with flat field',
  'Zu wenige Referenzen in unterschiedlichem Abstand zur Bildmitte, nicht ausgeglichen': 'Too few references at different distances from the centre, not corrected', 'Nicht ausgeglichen': 'Not corrected',
  'Kein Ziel-Panel': 'No target panel', 'Unter „Markieren“ ein Panel als Ziel festlegen.': 'Set a panel as target under “Mark”.',
  'Auffällige Referenzen': 'Conspicuous references', 'Als Ziel': 'As target',
  'Diese Panels weichen um mehr als 3 % vom Rest ab. Als Ziel setzen oder auf „Aus“ stellen, damit sie die Referenz nicht verfälschen.': 'These panels differ by more than 3 % from the rest. Set them as target or to “Off” so they do not skew the reference.',
  'Hinweise': 'Notes', 'Streuung': 'spread', 'Pegel': 'level',
  'Streuung: wie stark sich die Referenz-Panels untereinander unterscheiden. Pegel: Helligkeit der Referenzen in Prozent des Sensorbereichs.': 'Spread: how much the reference panels differ from each other. Level: brightness of the references in percent of the sensor range.',
  'Werte kopieren': 'Copy values', 'Bericht …': 'Report …', 'Werte kopiert': 'Values copied', 'Bericht speichern': 'Save report', 'Bericht gespeichert': 'Report saved', 'Text': 'Text',
  'Rest absenken um': 'lower the rest by',
  'Nicht alle Aufnahmen haben dieselbe Belichtung (ISO, Zeit, Blende). Helligkeiten lassen sich dann nicht vergleichen.': 'Not all shots have the same exposure (ISO, time, aperture). Brightness then cannot be compared.',
  'Die Aufnahmen haben unterschiedliche Bildgrößen. Alle Fotos mit derselben Kamera und Einstellung machen.': 'The shots have different image sizes. Take all photos with the same camera and settings.',
  'Flat-Field gewählt, aber keine Flat-Field-Aufnahme geladen. Es wird ohne Korrektur gerechnet.': 'Flat field selected but no flat-field shot loaded. Calculating without correction.',
  'Einige Panels liegen weit außerhalb der Bildmitte. Ohne Flat-Field oder Vignettierungs-Schätzung kann das Ergebnis dort um einige Prozent zu dunkel sein.': 'Some panels are far from the image centre. Without a flat field or vignetting estimate the result there can be a few percent too dark.',
  'Übersteuert: In mindestens einem Panel sind Sensorpixel am Anschlag. Kürzer belichten oder Blende schließen.': 'Clipped: in at least one panel sensor pixels are at their limit. Use a shorter exposure or close the aperture.',
  // ---- Kontrolle
  'In VMP eintragen': 'Enter in VMP', 'NovaStar VMP, für jedes Ziel-Panel:': 'NovaStar VMP, for each target panel:',
  'Bildschirm verbinden, unter ': 'Connect to the screen, under ', 'Correction → Modules': 'Correction → Modules', ' das Kabinett (bzw. Modul) des Ziel-Panels wählen.': ' select the cabinet (or module) of the target panel.',
  'Für Rot, Grün und Blau die Werte aus der Spalte „Neu“ eintragen. Nur absenken, nicht über den bisherigen Wert.': 'Enter the values from the “New” column for red, green and blue. Only lower, never above the previous value.',
  'Ist ein Wert mit * markiert, stattdessen die übrigen Panels in diesem Kanal absenken (siehe Ergebnis).': 'If a value is marked with *, lower the other panels in this channel instead (see result).',
  'Speichern bzw. an die Empfangskarte senden, dann Kontrollfotos machen.': 'Save or send to the receiving card, then take check photos.',
  'Eingetragen? Dann mit denselben Kameraeinstellungen und Standorten noch einmal fotografieren.': 'Entered? Then shoot again with the same camera settings and positions.',
  'Kontrollmessung': 'Check measurement', 'Verlauf': 'History', 'Grenzen': 'Limits',
  'Ziel: alle Abweichungen unter etwa 1 %. Ist es nach zwei Runden nicht besser, liegt es eher am Farbort (andere LED-Charge) als an der Helligkeit.': 'Goal: all deviations below about 1 %. If it does not improve after two rounds, the cause is more likely the colour point (different LED batch) than brightness.',
  'Die Kamera misst relativ: Panel gegen Nachbarn, je Grundfarbe. Das gleicht Helligkeit und Weißpunkt an, solange die LEDs dieselbe Wellenlänge haben. Den absoluten Farbort (z. B. eine grüne LED, die um ein paar Nanometer verschoben ist) sieht eine Kamera anders als das Auge. Dafür braucht es ein Colorimeter. Flecken innerhalb eines Panels lassen sich so nicht korrigieren, nur ganze Kabinette oder Module.': 'The camera measures relatively: panel against neighbours, per primary. That matches brightness and white point as long as the LEDs have the same wavelength. A camera sees the absolute colour point (e.g. a green LED shifted by a few nanometres) differently from the eye; that needs a colorimeter. Blotches within a panel cannot be corrected this way, only whole cabinets or modules.',
  // ---- Datei
  'Messung öffnen …': 'Open measurement …', 'Messung geöffnet': 'Measurement opened', 'Letzte Sitzung wiederhergestellt': 'Last session restored',
  // ---- Einführung, Hilfe
  'Willkommen': 'Welcome',
  'LED Wall Kalibrator gleicht ein einzelnes Panel einer LED-Wand an seine Nachbarn an. Gemessen wird mit RAW-Fotos einer normalen Kamera, das Ergebnis sind neue Werte für Rot, Grün und Blau zum Eintragen in die Software des LED-Controllers.': 'LED Wall Kalibrator matches a single panel of an LED wall to its neighbours. It measures with RAW photos from an ordinary camera; the result is new red, green and blue values to enter in the LED controller software.',
  'Testbild in Rot, Grün und Blau auf die Wand, je ein RAW-Foto mit fester Belichtung.': 'Red, green and blue test patterns on the wall, one RAW photo each with fixed exposure.',
  'Das Panel, das nicht passt, und seine Nachbarn im Foto aufziehen.': 'Draw the mismatching panel and its neighbours in the photo.',
  'Abweichung je Grundfarbe und die neuen Werte für VMP.': 'Deviation per primary and the new values for VMP.',
  'Werte eintragen, noch einmal fotografieren, Rest prüfen.': 'Enter the values, shoot again, check what remains.',
  'So entsteht ein gutes Foto': 'How to take a good photo', 'Die Kamera dient als Messgerät. Dafür muss jedes Foto gleich belichtet und unbearbeitet sein.': 'The camera serves as a measuring device. So every photo must be exposed the same and unprocessed.',
  'Womit möchtest du starten?': 'How would you like to start?',
  'Die Demo ist eine künstliche Wand aus 6 × 2 Kabinetten. Eines ist im Rot 6 % zu hell und im Blau 3 % zu dunkel.': 'The demo is a synthetic wall of 6 × 2 cabinets. One is 6 % too bright in red and 3 % too dark in blue.',
  'Mit der Demo': 'With the demo', 'Wand mit 12 Kabinetten': 'Wall with 12 cabinets', 'Eigene Messung': 'Own measurement', 'Mit „Aufnehmen“ beginnen': 'Start with “Capture”',
  'Einführung schließen': 'Close introduction', 'Schließen (Esc)': 'Close (Esc)', 'Zurück': 'Back', 'Weiter': 'Next', 'Ergebnis der Demo ansehen': 'See the demo result', 'Los geht’s': 'Let’s go',
  'Einführung anzeigen': 'Show introduction', 'Demo laden': 'Load demo', 'Sprache': 'Language', 'Tastenkürzel': 'Keyboard shortcuts',
  'Ziel aufziehen': 'Draw target', 'Referenz aufziehen': 'Draw reference', 'Rot, Grün, Blau, Weiß, Schwarz zeigen': 'Show red, green, blue, white, black', 'Panel löschen': 'Delete panel', 'Ganzes Foto': 'Whole photo', 'mit Ziehen: verschieben': 'with drag: pan',
  // ---- Menü, Hauptprozess
  'Über LED Wall Kalibrator': 'About LED Wall Kalibrator', 'Nach Updates suchen …': 'Check for updates …', 'Dienste': 'Services', 'LED Wall Kalibrator ausblenden': 'Hide LED Wall Kalibrator',
  'Andere ausblenden': 'Hide others', 'Alle einblenden': 'Show all', 'LED Wall Kalibrator beenden': 'Quit LED Wall Kalibrator', 'Datei': 'File', 'Speichern': 'Save', 'Speichern unter …': 'Save as …',
  'RAW-Fotos laden …': 'Load RAW photos …', 'Bericht exportieren …': 'Export report …', 'Beenden': 'Quit', 'Bearbeiten': 'Edit', 'Ausschneiden': 'Cut', 'Kopieren': 'Copy', 'Einfügen': 'Paste', 'Alles auswählen': 'Select all',
  'Testbild schließen': 'Close test pattern', 'Ansicht': 'View', 'Projektseite auf GitHub': 'Project page on GitHub', 'Bildschirm nicht gefunden': 'Display not found', 'Bildschirm {0}': 'Display {0}',
  // ---- Updates (aus Projection Studio)
  "Download fehlgeschlagen": "Download failed", "Update wird geladen …": "Downloading update …", "Die geladene Datei ist beschädigt (Prüfsumme stimmt nicht). Bitte später erneut versuchen.": "The downloaded file is damaged (checksum mismatch). Please try again later.", "ist verfügbar.": "is available.", "Download öffnen": "Open download", "Abbrechen": "Cancel", "Das Update wird bereits geladen.": "The update is already downloading.", "Updates sind in dieser Version nicht verfügbar.": "Updates are not available in this version.", "Keine Update-Informationen gefunden.": "No update information found.", "Server antwortet mit": "Server responded with", "LED Wall Kalibrator ist auf dem neuesten Stand.": "LED Wall Kalibrator is up to date.", "Für dieses System gibt es keine Update-Datei.": "There is no update file for this system.", "Update installieren": "Install update", "Später": "Later", "Diese Version überspringen": "Skip this version", "Eine neue Version von LED Wall Kalibrator ist verfügbar.": "A new version of LED Wall Kalibrator is available.", "Installiert": "Installed", "Das Update wird im Hintergrund geladen, man kann weiterarbeiten. Danach startet die App neu, das Projekt bleibt erhalten.": "The update downloads in the background while you keep working. The app then restarts and your project is kept.", "Update geladen": "Update downloaded", "ist bereit.": "is ready.", "Installieren und neu starten": "Install and restart", "Update nicht möglich": "Update not possible", "Download-Seite öffnen": "Open download page", "Zum Installieren startet die App neu. Das Testbild wird dabei kurz beendet.": "The app restarts to install. The test pattern closes briefly.", "Version": "Version", "OK": "OK",
  // ---- Bericht
  'Standort ': 'Position ', 'Rolle': 'Role', 'Aufnahme': 'Shot', 'Abstand Mitte': 'Distance to centre', 'Referenz': 'Reference',
};

const PATTERNS = [
  [/^(\d+) Fotos zugeordnet: (.+)\. Bitte prüfen\.$/, (m) => `${m[1]} photos assigned: ${m[2]}. Please check.`],
  [/^Flat-Field konnte nicht gelesen werden: (.+)$/, (m) => `Flat field could not be read: ${m[1]}`],
  [/^Wand in (\d+) × (\d+) Kabinette geteilt\..*$/, (m) => `Wall split into ${m[1]} × ${m[2]} cabinets. Adjust the grid on the right, click the target cabinet and choose “Target”.`],
  [/^Panels von (.+) übernommen$/, (m) => `Panels copied from ${m[1]}`],
  [/^Standort (\d+)$/, (m) => `Position ${m[1]}`],
  [/^Standort (\d+) angelegt\. Fotos laden oder hierher ziehen\.$/, (m) => `Position ${m[1]} added. Load photos or drag them here.`],
  [/^(.+) angelegt\. Fotos laden oder hierher ziehen\.$/, (m) => `${m[1]} added. Load photos or drag them here.`],
  [/^Konnte nicht geöffnet werden: (.+)$/, (m) => `Could not be opened: ${m[1]}`],
  [/^(Rot|Grün|Blau|Weiß): sehr wenig Signal.*$/, (m) => `${tr(m[1])}: very little signal (below 2 % of the sensor range). Expose longer or open the aperture, otherwise the measurement is noisy.`],
  [/^(Rot|Grün|Blau|Weiß): Die Referenz-Panels unterscheiden sich untereinander um (.+) %\..*$/, (m) => `${tr(m[1])}: the reference panels differ from each other by ${m[2]} %. The reference is therefore uncertain.`],
  [/^(Rot|Grün|Blau|Weiß): Keine Referenz-Panels markiert\.$/, (m) => `${tr(m[1])}: no reference panels marked.`],
  [/^(.+), (Rot|Grün|Blau): Der Farbton weicht ab \((.+) % in den Nebenkanälen\)\..*$/, (m) => `${m[1]}, ${tr(m[2])}: the hue differs (${m[3]} % in the secondary channels). Brightness can be matched, the colour point needs a colorimeter.`],
  [/^Kontrolle (\d+)$/, (m) => `Check ${m[1]}`],
  [/^(Rot|Grün|Blau|Weiß|Schwarz): (.+)$/, (m) => `${tr(m[1])}: ${tr(m[2])}`],
  [/^(.+) \((Rot|Grün|Blau|Weiß|Schwarz|[RGBWK])\)$/, (m) => `${tr(m[1])} (${m[2].length > 1 ? tr(m[2]) : m[2]})`],
];

const NUM = /\d+(?:[.,]\d+)?/g;

/** Text in der eingestellten Sprache. */
export function tr(s) {
  if (lang === 'de' || typeof s !== 'string' || !s) return s;
  const hit = EN[s];
  if (hit !== undefined) return hit;
  if (s.includes(' · ')) return s.split(' · ').map(tr).join(' · ');
  const nums = [];
  const key = s.replace(NUM, (n) => `{${nums.push(n) - 1}}`);
  if (nums.length && EN[key] !== undefined) return EN[key].replace(/\{(\d+)\}/g, (_, i) => nums[i]);
  for (const [re, fn] of PATTERNS) { const m = s.match(re); if (m) return fn(m); }
  return s;
}

/**
 * Statisches HTML übersetzen (Texte und Attribute). Der erste Aufruf merkt sich die Knoten mit ihrem
 * deutschen Original; spätere Aufrufe übersetzen nur diese. Dynamisch erzeugte Teile baut die App neu.
 */
const registry = new WeakMap();
export function translateDom(root) {
  let reg = registry.get(root);
  if (!reg) {
    reg = { texts: [], attrs: [] };
    const walker = root.ownerDocument.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.nodeValue.trim()) reg.texts.push([n, n.nodeValue]);
    for (const e of root.querySelectorAll('[data-tip],[aria-label],[title],[placeholder]'))
      for (const a of ['data-tip', 'aria-label', 'title', 'placeholder']) if (e.hasAttribute(a)) reg.attrs.push([e, a, e.getAttribute(a)]);
    registry.set(root, reg);
  }
  for (const [n, orig] of reg.texts) {
    if (!n.isConnected) continue;
    const lead = orig.match(/^\s*/)[0], trail = orig.match(/\s*$/)[0];
    n.nodeValue = lead + tr(orig.trim()) + trail;
  }
  for (const [e, a, orig] of reg.attrs) if (e.isConnected) e.setAttribute(a, tr(orig));
}
