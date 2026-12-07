// RAW-Sensordaten (Bayer-Mosaik) in ein lineares, verkleinertes Messbild umrechnen.
//
// Gemessen wird direkt auf den Sensorwerten: Schwarzwert abziehen, durch den Weißpunkt teilen, je
// Farbfilter (R, G, B) getrennt mitteln. Kein Demosaicing, kein Weißabgleich, keine Tonwertkurve.
// So bleibt jeder Wert proportional zum Licht, das auf den Sensor fällt. Das Bild wird dabei in
// Blöcke (bin × bin Sensorpixel, bin gerade) zusammengefasst; ein Panel-Mittelwert über viele
// Blöcke ist derselbe wie über die einzelnen Pixel.

/** Farbe des Sensorpixels (Zeile, Spalte im sichtbaren Bild): 0 = Rot, 1 = Grün, 2 = Blau, -1 = unbekannt. */
export function cfaColor(filters, cdesc, row, col) {
  const i = (filters >>> ((((row << 1) & 14) | (col & 1)) << 1)) & 3;
  const c = String(cdesc || 'RGBG')[i];
  return c === 'R' ? 0 : c === 'G' ? 1 : c === 'B' ? 2 : -1;
}

/** 2 × 2-Muster der Farbfilter, z. B. [[0,1],[1,2]] für RGGB. */
export function cfaPattern(filters, cdesc) {
  return [[cfaColor(filters, cdesc, 0, 0), cfaColor(filters, cdesc, 0, 1)], [cfaColor(filters, cdesc, 1, 0), cfaColor(filters, cdesc, 1, 1)]];
}

/** Prüft, ob die Datei ein gewöhnliches Bayer-Mosaik hat. Liefert null oder einen Grund (deutsch). */
export function unsupportedReason(meta) {
  const f = meta?.filters >>> 0;
  if (!f) return 'Die Datei enthält kein Bayer-Mosaik (z. B. ein bereits entwickeltes Bild oder ein Foveon-Sensor). Bitte eine unveränderte RAW-Datei der Kamera verwenden.';
  if (f === 9 || f === 1) return 'Sensoren mit X-Trans- oder Leaf-Muster werden nicht unterstützt.';
  const p = cfaPattern(f, meta.cdesc).flat();
  if (p.includes(-1) || !p.includes(0) || !p.includes(1) || !p.includes(2)) return `Unbekanntes Farbfilter-Muster (${meta.cdesc || '?'}).`;
  return null;
}

/** Schwarz- und Weißwert aus den LibRaw-Metadaten. */
export function levelsOf(meta) {
  const c = meta?.color_data || {};
  let black = Number(c.black) || 0;
  const dngBlack = Number(c.dng_levels?.dng_black) || 0;
  if (!black && dngBlack) black = dngBlack;
  let white = Number(c.maximum) || 0;
  const dngWhite = c.dng_levels?.dng_whitelevel?.[0];
  if (!white && dngWhite) white = Number(dngWhite);
  if (!white) white = 65535;
  return { black, white };
}

/** Blockgröße (gerade), so dass die längere Seite höchstens maxSide Blöcke hat. */
export function chooseBin(width, height, maxSide = 1600) {
  let b = Math.ceil(Math.max(width, height) / maxSide);
  if (b < 2) b = 2;
  if (b % 2) b++;
  return b;
}

/**
 * Mosaik zusammenfassen.
 * raw: { data: Uint16Array, raw_width, raw_height, width, height, top_margin, left_margin }
 * meta: LibRaw-Metadaten (filters, cdesc, color_data)
 * Rückgabe: { w, h, bin, width, height, ch: [R, G, B] (Float32Array, 0 = Schwarz, 1 = Weißpunkt), clip: Uint8Array (Anteil übersteuerter Pixel × 255) }
 */
export function binMosaic(raw, meta, { maxSide = 1600, clipLevel = 0.985 } = {}) {
  const width = raw.width, height = raw.height;
  const bin = chooseBin(width, height, maxSide);
  const w = Math.floor(width / bin), h = Math.floor(height / bin);
  const { black, white } = levelsOf(meta);
  const range = Math.max(1, white - black);
  const clipAt = black + range * clipLevel;
  const pat = cfaPattern(meta.filters >>> 0, meta.cdesc);
  const pitch = raw.raw_width;
  const top = raw.top_margin || 0, left = raw.left_margin || 0;
  const data = raw.data;
  const ch = [new Float32Array(w * h), new Float32Array(w * h), new Float32Array(w * h)];
  const clip = new Uint8Array(w * h);
  // Anzahl je Farbe in einem Block (für gerade bin immer gleich)
  const cnt = [0, 0, 0];
  for (let y = 0; y < bin; y++) for (let x = 0; x < bin; x++) cnt[pat[y & 1][x & 1]]++;
  const sums = new Float64Array(3);
  for (let by = 0; by < h; by++) {
    for (let bx = 0; bx < w; bx++) {
      sums[0] = sums[1] = sums[2] = 0;
      let clipped = 0;
      for (let y = 0; y < bin; y++) {
        const row = by * bin + y;
        const p0 = (row + top) * pitch + left + bx * bin;
        const pr = pat[row & 1];
        for (let x = 0; x < bin; x++) {
          const v = data[p0 + x];
          if (v >= clipAt) clipped++;
          sums[pr[x & 1]] += v; // Spalte bx*bin+x hat dieselbe Parität wie x, weil bin gerade ist
        }
      }
      const i = by * w + bx;
      for (let c = 0; c < 3; c++) ch[c][i] = (sums[c] / cnt[c] - black) / range;
      clip[i] = Math.min(255, Math.round((clipped / (bin * bin)) * 255));
    }
  }
  return { w, h, bin, width, height, ch, clip };
}

/** Wichtige Aufnahmedaten aus den Metadaten (für Anzeige und Vergleich der Belichtung). */
export function exposureOf(meta) {
  const lens = meta?.lens?.Lens || meta?.lens?.makernotes?.Lens || '';
  return {
    camera: [meta?.camera_make, meta?.camera_model].filter(Boolean).join(' ').trim(),
    iso: Number(meta?.iso_speed) || null,
    shutter: Number(meta?.shutter) || null,
    aperture: Number(meta?.aperture) || null,
    focal: Number(meta?.focal_len) || null,
    lens: String(lens).trim(),
    time: meta?.timestamp ? new Date(meta.timestamp).toISOString() : null,
  };
}

/** Haben zwei Aufnahmen dieselbe Belichtung (ISO, Zeit, Blende)? Kleine Rundungsunterschiede zählen nicht. */
export function sameExposure(a, b) {
  const near = (x, y) => (!x && !y) || (x && y && Math.abs(x / y - 1) < 0.02);
  return near(a?.iso, b?.iso) && near(a?.shutter, b?.shutter) && near(a?.aperture, b?.aperture);
}

/** Belichtungszeit lesbar: 1/60 s, 0,5 s, 2 s. */
export function shutterText(t, locale = 'de-DE') {
  if (!t) return '–';
  if (t >= 0.3) return `${Number(t).toLocaleString(locale, { maximumFractionDigits: 1 })} s`;
  return `1/${Math.round(1 / t)} s`;
}
