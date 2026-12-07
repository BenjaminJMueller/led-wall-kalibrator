// Künstliche Aufnahmen einer LED-Wand: für die Demo und für die Tests.
// Eine Wand aus cols × rows Kabinetten, ein Kabinett ist im Rot heller und im Blau dunkler als die anderen,
// dazu Vignettierung des Objektivs, Fugen zwischen den Kabinetten und Rauschen.
import { rectQuad, splitQuad } from './geometry.js';

/** Antwort der Kamerakanäle (R, G, B) auf die Grundfarben der LEDs. */
export const RESPONSE = { R: [0.55, 0.05, 0.006], G: [0.07, 0.6, 0.09], B: [0.012, 0.08, 0.5] };

export const DEMO = {
  cols: 6,
  rows: 2,
  wall: rectQuad(0.15, 0.15, 0.85, 0.85),
  target: { col: 3, row: 0 },
  targetGain: { R: 1.06, G: 1.0, B: 0.97 },
  vignette: 0.25, // Abfall zur Bildecke: 1 − 0,25 · r²
  ambient: 0.0015,
};

/** Zahl 0…1 aus einer ganzen Zahl (gut durchmischt, deterministisch). */
export function hash01(n) {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function rng(seed = 1) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/** Kleine, feste Streuung je Kabinett (±0,5 %). */
function cellGain(col, row, k, cfg) {
  if (col === cfg.target.col && row === cfg.target.row && k !== 'W' && k !== 'K') return cfg.targetGain[k];
  return 1 + (hash01(1000 + col * 31 + row * 7 + k.charCodeAt(0) * 101) - 0.5) * 0.01;
}

/** Linearer Wert (0…1 des Sensorbereichs) an der Bildstelle u, v für Aufnahme k. */
export function sceneRGB(u, v, k, cfg = DEMO, aspect = 1.5) {
  const out = [cfg.ambient, cfg.ambient, cfg.ambient];
  const [[x0, y0], , [x1, y1]] = cfg.wall;
  if (k !== 'K' && u >= x0 && u < x1 && v >= y0 && v < y1) {
    const fu = ((u - x0) / (x1 - x0)) * cfg.cols, fv = ((v - y0) / (y1 - y0)) * cfg.rows;
    const col = Math.floor(fu), row = Math.floor(fv);
    const seam = Math.min(fu - col, 1 - (fu - col), (fv - row) * 2, (1 - (fv - row)) * 2) < 0.012;
    if (!seam) {
      const prim = k === 'W' ? ['R', 'G', 'B'] : [k];
      for (const p of prim) {
        const g = cellGain(col, row, p, cfg);
        for (let c = 0; c < 3; c++) out[c] += RESPONSE[p][c] * g;
      }
    }
  }
  const dx = (u - 0.5) * aspect, dy = v - 0.5;
  const r2 = (dx * dx + dy * dy) / ((0.5 * aspect) ** 2 + 0.25);
  const vig = 1 - cfg.vignette * r2;
  return out.map((x) => x * vig);
}

/** Verkleinertes Messbild direkt erzeugen (wie binMosaic es liefern würde). */
export function makeBinnedShot(k, { w = 600, h = 400, cfg = DEMO, noise = 0.002, seed = 7, exp } = {}) {
  const ch = [new Float32Array(w * h), new Float32Array(w * h), new Float32Array(w * h)];
  const rnd = rng(seed + k.charCodeAt(0));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = sceneRGB((x + 0.5) / w, (y + 0.5) / h, k, cfg, w / h);
      for (let c = 0; c < 3; c++) ch[c][y * w + x] = v[c] + (rnd() - 0.5) * 2 * noise;
    }
  }
  return { w, h, bin: 2, width: w * 2, height: h * 2, ch, clip: new Uint8Array(w * h), exp: exp || { camera: 'Demo', iso: 100, shutter: 1 / 30, aperture: 8, focal: 50, lens: '' } };
}

/** Kabinette der Demo-Wand als Vierecke. */
export function demoCells(cfg = DEMO) {
  return splitQuad(cfg.wall, cfg.cols, cfg.rows);
}

/**
 * Volles Bayer-Mosaik (RGGB, 14 Bit, Schwarzwert 512) für eine Testdatei.
 * Rückgabe: Uint16Array (width × height).
 */
export function makeMosaic(k, width, height, { cfg = DEMO, black = 512, white = 16383, noise = 0.002, seed = 3 } = {}) {
  const data = new Uint16Array(width * height);
  const rnd = rng(seed + k.charCodeAt(0));
  const pat = [[0, 1], [1, 2]];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = sceneRGB((x + 0.5) / width, (y + 0.5) / height, k, cfg, width / height)[pat[y & 1][x & 1]];
      const s = black + (v + (rnd() - 0.5) * 2 * noise) * (white - black);
      data[y * width + x] = Math.max(0, Math.min(65535, Math.round(s)));
    }
  }
  return data;
}
