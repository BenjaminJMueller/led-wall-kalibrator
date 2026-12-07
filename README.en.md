# LED Wall Kalibrator

[Deutsch](README.md) · English

LED Wall Kalibrator matches a single panel (cabinet or module) of an LED wall to its neighbours, on macOS and Windows. It measures with RAW photos from an ordinary system camera: one photo each with a red, green and blue test pattern, and the panel and its neighbours are marked in the photo. The app compares the brightness per primary directly on the sensor data and outputs new values for red, green and blue, to be entered in the LED controller's software (e.g. NovaStar VMP).

![Result](docs/screenshots/03-ergebnis.png)

> Beta: LED Wall Kalibrator was [developed with AI](#developed-with-ai) and has so far been tested with synthetic shots and real RAW files, but not yet on a real LED wall. Bugs and gaps are likely, see [Features and limitations](#features-and-limitations). If it helps someone with their own project anyway, I'm glad.

Download: [macOS (.dmg, on the latest release page)](https://github.com/BenjaminJMueller/led-wall-kalibrator/releases/latest) · [Windows, installer (.exe)](https://github.com/BenjaminJMueller/led-wall-kalibrator/releases/latest/download/LED-Wall-Kalibrator-Setup.exe) · [Windows, portable (.exe)](https://github.com/BenjaminJMueller/led-wall-kalibrator/releases/latest/download/LED-Wall-Kalibrator-Portable.exe) · [Installation notes](#installation)

The screenshots show the German interface; English can be selected in the app.

## Background

LED Wall Kalibrator was created for teaching. The occasion was an LED wall with NovaStar control (KU20 controller, VMP software) where a single cabinet no longer matched its neighbours in brightness and colour. The eye spots such a difference immediately, but adjusting by hand is hard: whether a panel is 3 % or 6 % too bright in red cannot be judged, and after every change the wall looks a little different again.

A cabinet's calibration data is stored on its receiving card and often also in the memory of each module. Before measuring, it is worth reloading this data in VMP. If the panel still does not match afterwards, for example after a module swap or due to ageing, the only remedy is matching.

## Existing tools

There are established systems for calibrating LED walls, among others:

- NovaStar NovaCLB and CalCube: point-by-point calibration with a measurement camera, tied to a USB dongle and licence; supported cameras are specific Canon models or NovaStar's own Caliris cameras
- Colorlight and Linsn offer comparable systems for their own controllers
- calibration as a service by the panel manufacturer or dealer
- colorimeters and spectrometers (e.g. Calibrite, Konica Minolta, Klein) for spot measurement of luminance and chromaticity
- Netflix OpenVPCal for matching camera and LED wall in virtual production, not for the uniformity of individual panels

## Why a tool of its own

For a single panel that does not match, a full point-by-point calibration is oversized and not possible without a licence and a suitable camera. NovaStar's coefficient format is not openly documented, so custom per-pixel correction data cannot be loaded. What VMP can do: adjust red, green and blue per cabinet or module. That only takes three well-measured numbers.

This led to the requirements for this tool:

- measurement with a camera that is already there (e.g. Sony Alpha 7R), straight from the RAW file, without developing it in an image editor
- measure each primary separately, because VMP corrects per primary
- compare panel against neighbours instead of measuring absolute values, so exposure and camera do not matter
- take lens vignetting and viewing angle into account, because the neighbours are not in the centre of the image
- the values to enter as the result, with a check measurement afterwards
- runs on an ordinary computer under macOS and Windows, understandable even for students without prior experience

## Technical approach

### RAW data

The RAW file is read with [LibRaw](https://www.libraw.org/) (as WebAssembly, [libraw-wasm](https://github.com/ybouane/LibRaw-Wasm)). It uses the sensor's unmodified Bayer mosaic: subtract the black level, divide by the white point, average the pixels separately per colour filter (R, G, B). No demosaicing, no white balance, no tone curve, no lens correction. Every value is therefore proportional to the light on the sensor. The image is binned into blocks (6 × 6 sensor pixels at 61 megapixels); the average over a panel stays the same. Clipped pixels are counted per block and reported. All formats LibRaw reads are supported, including Sony ARW (compressed too), DNG, Canon CR2/CR3 and Nikon NEF. Sensors without a Bayer pattern (Fujifilm X-Trans) are not supported.

### Measurement

Panels are marked as quadrilaterals, perspective distortion included. Only the interior is measured; an adjustable border (default 15 %) with seams and edges is left out. A whole wall can be marked as one quadrilateral and divided into columns and rows; the cabinets follow via a projective mapping. A photo with a black test pattern captures stray light and reflections and is subtracted.

For each primary the matching camera channel counts (red pattern, red channel). The reference is the median of the reference panels, and the target is expressed as a ratio to it. New value = current value / ratio. Because LED channels can only be lowered, for a panel that is too dark the app computes how much the other panels would have to be lowered in that channel instead. Deviations below 0.5 % are left unchanged. If the off-channels (such as green in the red pattern) deviate differently for the target than for the references, that points to a different chromaticity, and the app says so.

### Vignetting

Lenses get darker towards the edge of the image, and LEDs emit less at an angle. Together this can amount to a few percent, as much as the difference to be measured. Three options:

- Estimate (default): with at least 6 reference panels at different distances from the image centre, a falloff of the form exp(k₁r² + k₂r⁴) is fitted, with robust weighting so a conspicuous panel does not skew the estimate.
- Flat field: a shot of an evenly lit surface with the same lens, aperture and focal length, for example through opal glass or a diffuser in front of the lens. It is smoothed and divided out.
- Off: then target and references should be close to the image centre. The app warns when panels are far out.

## Workflow

The app guides through the measurement in four steps, switchable at the top centre. The camera positions with their photos are on the left, the photo in the middle, the settings of the current step on the right. Explanations of individual settings are behind the info symbols (i).

### 1. Shoot

The app shows a full-screen test pattern on a chosen display output: red, green, blue, white or black, level adjustable (default 100 %). This output is the one that goes to the LED controller. Alternatively, use the controller's own test pattern (in VMP). Both pass through the same receiving card correction. In the test pattern window the keys R, G, B, W and K change the colour, Esc closes it.

One RAW photo per test pattern, all with the same settings:

- mode M, ISO 100, aperture f/8, fixed white balance, no JPEG, no picture profiles, lens corrections off
- shutter speed 1/30 s or longer, a multiple of the LEDs' refresh, otherwise stripes appear; mechanical shutter instead of electronic
- tripod, frontal, target panel in the centre of the image, neighbours left and right at a similar distance from the centre; slightly defocused against moiré
- darken the room, let the wall warm up for about 30 minutes
- do not overexpose: the histogram must leave room on the right

<p>
  <img src="docs/screenshots/01-aufnehmen.png" width="49%" alt="Shoot">
  <img src="docs/screenshots/02-markieren.png" width="49%" alt="Mark">
</p>

### 2. Mark

Load RAW photos or drag them into the window. If the colour is in the file name (*red*, *green*, *blue*, *white*, *black*, the German *rot*, *gruen*, *blau*, *weiss*, *schwarz*, or *R*, *G*, *B*, *W*, *K*), it is recognised; otherwise the photos are assigned to red, green, blue, white and black in order. For each photo the app shows camera, ISO, shutter speed, aperture and exposure level.

Mark with the tools at the top right of the photo: *Target* (Z) for the panel that does not match, *Reference* (N) for the neighbours, *Wall* (W) for all cabinets at once. The corners can be dragged individually onto the seams. For the wall, the cabinets follow in perspective; the grid (columns × rows) is set on the right. Each panel is *Target*, *Reference* or *Off*. Several camera positions are possible, for example one photo per panel in the centre of the image. Panels with the same name are combined across all positions.

### 3. Result

For each target panel: the deviation per primary, the currently set value (taken from VMP, default 100 %) and the new value. The *Deviation* view colours each panel by its deviation from the reference, so a second conspicuous panel stands out too. The app also lists such panels. Below that, notes on the measurement: differing exposure, clipping, too little signal, spread of the references, hue. The values can be copied or saved as a report (CSV or text). The unit is percent or 0 to 255, depending on how VMP shows the values.

<p>
  <img src="docs/screenshots/03-abweichung.png" width="49%" alt="Deviation">
  <img src="docs/screenshots/04-kontrolle.png" width="49%" alt="Check">
</p>

### 4. Check

The new values are entered in VMP (for the cabinet or module of the target panel, under *Correction → Modules*), then saved or sent to the receiving card. *Check measurement* carries positions and panels over into a new round, where the entered values count as the current state. After new photos with the same settings, the history shows what is left of the deviation. The goal is about 1 % per primary.

Measurements are saved automatically and can be saved as a file (*.ledcal.json*; the RAW files stay where they are). Every step can be undone. On first launch an introduction explains the steps and offers a demo: a synthetic wall of 6 × 2 cabinets in which one cabinet is 6 % too bright in red and 3 % too dark in blue. It can be reopened at any time via *Help* (?). The interface is in German; English can be selected in the menu *View → Language* or under *Help*.

![Wall as grid](docs/screenshots/05-wand-raster.png)

## Features and limitations

| | |
|---|---|
| Cameras and formats | all RAW formats LibRaw reads with a Bayer sensor, e.g. Sony ARW (uncompressed, lossless and lossy compressed), DNG, Canon CR2/CR3, Nikon NEF, Panasonic RW2, Olympus ORF. Not: JPEG, HEIF, TIFF, Fujifilm X-Trans. |
| Shots | per camera position red, green, blue, optionally white (for checking) and black (stray light is subtracted); any number of positions |
| Panels | quadrilaterals (perspective too), role target, reference or off; whole wall as a grid up to 40 × 20 cabinets |
| Vignetting | estimated from the references (from 6 panels), via a flat-field shot, or off |
| Result | deviation per primary, new value in percent or 0 to 255, lowering of the other panels if the target is too dark; report as CSV or text |
| Test pattern | full screen in red, green, blue, white, black on a selectable display, level 10 to 100 % |
| Languages | German (default), English |
| Systems | macOS 11 or later (Apple silicon and Intel), Windows 10/11 64-bit |

Tested: with synthetic shots (calculation and interface, including DNG files via LibRaw) and with a real Sony ARW file (reading, exposure data, clipping). Not yet on a real LED wall.

Known limitations:

- The camera measures relatively: panel against neighbours, per primary. That matches brightness and white point as long as the LEDs have the same wavelength. A camera sees the absolute chromaticity differently from the eye (its colour filters do not match the standard observer). If a panel has LEDs from a different batch, it may still look slightly different to the eye after matching. That requires a colorimeter.
- Only a whole panel (cabinet or module) is corrected, with three values. Blotches or individual pixels within a panel cannot be evened out this way.
- The app does not write calibration files for the controller. The values are entered by hand in VMP.
- The values in VMP are assumed to act linearly (half the value, half the brightness). The check measurement shows whether that holds.
- Measurement is at full drive (or the chosen level). Differences that only appear in dark grey levels are not captured.
- The Mac app is not signed and notarised by Apple, so the first launch needs a workaround (see below).
- The menu paths in VMP come from the manual and have not yet been verified on the real software.

## Installation

Older versions are under [Releases](https://github.com/BenjaminJMueller/led-wall-kalibrator/releases). The version number is in the *Help* menu.

The Mac app is not notarised by Apple, so macOS blocks it on first launch. From macOS 15, open the app once, close the message and then click *Open Anyway* at the bottom of *System Settings → Privacy & Security*. Up to macOS 14, right-click the app → *Open* is enough. The same instructions are in the DMG as an image and as *Bitte lesen*. Alternatively run this once in Terminal:

```sh
xattr -dr com.apple.quarantine "/Applications/LED Wall Kalibrator.app"
```

On Windows, SmartScreen may appear. Click *More info* and *Run anyway*.

### Updates

macOS: *LED Wall Kalibrator → Check for Updates …*, Windows: *Help → Check for Updates …*. The app also checks at startup, at most once a day; there are no other background requests. If there is a new version, the app downloads it in the background on request, verifies the checksum and then restarts. The measurement is kept. On macOS the app must be in the *Applications* folder and launched from there. The portable Windows version only updates by hand.

## Developed with AI

LED Wall Kalibrator was created with artificial intelligence. The code, tests and documentation were written by [Claude Code](https://claude.com/claude-code), an AI programming tool by Anthropic. The idea, the practical requirements and the guidelines for structure and design come from me; they follow [Projection Studio](https://github.com/BenjaminJMueller/projection-studio) and [Raumklang](https://github.com/BenjaminJMueller/immersive-audio-suite).

Every change goes through the same automated tests (see [Development](#development)). Changes by the AI are marked as co-author in the version history. If you find a bug, please open an [issue](https://github.com/BenjaminJMueller/led-wall-kalibrator/issues).

## Development

With Node.js 22:

```sh
npm install
npm start          # start the app
npm test           # unit tests: RAW mosaic, geometry, measurement, vignetting, gain
npm run test:e2e   # click once through the whole app (with DNG test files), screenshots go to test-output/
npm run dist       # build the installer for your own system
```

On Linux without a display, run the E2E test with `xvfb-run -a npm run test:e2e`.

The main folders:

```
src/main/       main process: windows, test pattern, files, menu, updates
src/renderer/   interface, photo view, reading RAW (LibRaw)
src/pattern/    full-screen test pattern for the LED wall
src/core/       RAW mosaic binning, geometry, measurement and evaluation, demo wall
src/shared/     measurement format, translation, versions
test/           unit tests, DNG generation for tests, E2E click path
```

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE): use, modification and distribution are allowed for non-commercial purposes, e.g. in teaching, research, privately or by non-profit organisations and public authorities. Commercial use only by arrangement. LibRaw is licensed under LGPL 2.1 or CDDL 1.0, libraw-wasm under the ISC licence.

© 2026 Prof. Dr.-Ing. Benjamin Müller
