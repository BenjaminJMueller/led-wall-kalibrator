import test from 'node:test';
import assert from 'node:assert/strict';
import { squareToQuad, splitQuad, insetQuad, rectQuad, pointInPoly, radiusOf, moveQuad } from '../src/core/geometry.js';
import { cfaColor, cfaPattern, binMosaic, chooseBin, unsupportedReason, sameExposure, shutterText, levelsOf } from '../src/core/raw.js';
import { regionStats, fitVignette, gainFor, evaluate, makeFlat, pct, solve } from '../src/core/measure.js';
import { makeBinnedShot, demoCells, makeMosaic, DEMO } from '../src/core/synth.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} ≠ ${b} (±${tol})`);

test('Einheitsquadrat auf Viereck: Ecken und Perspektive', () => {
  const q = [[0.1, 0.2], [0.8, 0.1], [0.9, 0.9], [0.2, 0.7]];
  const m = squareToQuad(q);
  [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => { const p = m(u, v); near(p[0], q[i][0], 1e-9); near(p[1], q[i][1], 1e-9); });
  const r = rectQuad(0.2, 0.3, 0.6, 0.5), mr = squareToQuad(r);
  const c = mr(0.5, 0.5); near(c[0], 0.4, 1e-12); near(c[1], 0.4, 1e-12);
});

test('Viereck in Kabinette teilen, Rand weglassen', () => {
  const cells = splitQuad(rectQuad(0, 0, 0.6, 0.2), 6, 2);
  assert.equal(cells.length, 12);
  near(cells[7].quad[0][0], 0.1, 1e-12); near(cells[7].quad[0][1], 0.1, 1e-12);
  const ins = insetQuad(rectQuad(0, 0, 1, 1), 0.1);
  near(ins[0][0], 0.1, 1e-12); near(ins[2][1], 0.9, 1e-12);
  assert.ok(pointInPoly(0.5, 0.5, ins) && !pointInPoly(0.05, 0.5, ins));
  near(radiusOf(0.5, 0.5), 0, 1e-12); near(radiusOf(1, 1), 1, 1e-12);
  const mv = moveQuad(rectQuad(0.8, 0.8, 0.9, 0.9), 0.5, 0); near(mv[1][0], 1, 1e-12);
});

test('Bayer-Muster aus LibRaw-filters (Sony: RGGB)', () => {
  const f = 3031741620; // 0xB4B4B4B4
  assert.deepEqual(cfaPattern(f, 'RGBG'), [[0, 1], [1, 2]]);
  assert.equal(cfaColor(f, 'RGBG', 3, 3), 2);
  assert.equal(unsupportedReason({ filters: f, cdesc: 'RGBG' }), null);
  assert.ok(unsupportedReason({ filters: 0 }));
  assert.ok(unsupportedReason({ filters: 9, cdesc: 'RGBG' }));
});

test('Mosaik zusammenfassen: linear, Schwarzwert ab, Ränder des Sensors beachtet', () => {
  const W = 40, H = 20, left = 4, top = 2, RW = W + left, RH = H + top;
  const data = new Uint16Array(RW * RH).fill(9999);
  const pat = [[0, 1], [1, 2]], val = [1000 + 512, 2000 + 512, 4000 + 512];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data[(y + top) * RW + x + left] = val[pat[y & 1][x & 1]];
  data[(top + 1) * RW + left + 2] = 16383; // ein übersteuertes Pixel
  const img = binMosaic({ data, raw_width: RW, raw_height: RH, width: W, height: H, top_margin: top, left_margin: left },
    { filters: 3031741620, cdesc: 'RGBG', color_data: { black: 512, maximum: 16383 } }, { maxSide: 10 });
  assert.equal(img.bin, 4); assert.equal(img.w, 10); assert.equal(img.h, 5);
  near(img.ch[0][7], 1000 / 15871, 1e-6); near(img.ch[2][7], 4000 / 15871, 1e-6);
  assert.ok(img.clip[0] > 0 && img.clip[7] === 0);
  assert.equal(chooseBin(9504, 6336), 6);
  assert.deepEqual(levelsOf({ color_data: { black: 0, maximum: 0, dng_levels: { dng_black: 256, dng_whitelevel: [4095] } } }), { black: 256, white: 4095 });
});

test('Belichtung vergleichen und anzeigen', () => {
  assert.ok(sameExposure({ iso: 100, shutter: 1 / 30, aperture: 8 }, { iso: 100, shutter: 0.0333, aperture: 8 }));
  assert.ok(!sameExposure({ iso: 100, shutter: 1 / 30, aperture: 8 }, { iso: 200, shutter: 1 / 30, aperture: 8 }));
  assert.equal(shutterText(1 / 60), '1/60 s');
  assert.equal(shutterText(2), '2 s');
  assert.equal(pct(0.042), '+4,2 %');
  assert.equal(pct(-0.03, 1, 'en-US'), '−3.0 %');
});

test('Gain: nur absenken, sonst Rest der Wand', () => {
  near(gainFor(100, 1.06).value, 94.34, 0.01);
  const g = gainFor(100, 0.97);
  assert.ok(g.clamped); near(g.value, 100, 1e-9); near(g.others, 0.97, 1e-9);
  near(gainFor(90, 0.97).value, 92.78, 0.01);
  near(gainFor(255, 1.1, 255).value, 231.8, 0.1);
  assert.ok(gainFor(100, 0.997).keep && !gainFor(100, 0.997).clamped);
});

test('Lineares Gleichungssystem', () => {
  const x = solve([[2, 1], [1, 3]], [3, 5]);
  near(x[0], 0.8, 1e-12); near(x[1], 1.4, 1e-12);
});

test('Vignettierung robust schätzen, auch mit einem Ausreißer', () => {
  const s = [];
  for (let i = 0; i < 20; i++) { const r = i / 20; s.push({ r, v: 0.4 * Math.exp(-0.3 * r * r), group: 'R' }, { r, v: 0.2 * Math.exp(-0.3 * r * r), group: 'G' }); }
  s.push({ r: 0.5, v: 0.4 * 1.2, group: 'R' });
  const f = fitVignette(s);
  assert.ok(f.ok); near(f.factor(0.8), Math.exp(-0.3 * 0.64), 0.004);
  assert.equal(fitVignette(s.slice(0, 3)).ok, false);
});

function demoProject(roleOf = () => 'ref') {
  const regions = demoCells().map((c, i) => ({ id: `r${i}`, name: `Kabinett ${c.col + 1}/${c.row + 1}`, role: c.col === DEMO.target.col && c.row === DEMO.target.row ? 'target' : roleOf(c), quad: c.quad }));
  return { stations: [{ id: 's1', name: 'Standort 1', round: 0, regions }], settings: { inset: 0.15, vignette: 'auto', unit: 'percent' } };
}
const demoImages = () => ({ s1: Object.fromEntries(['R', 'G', 'B', 'W', 'K'].map((k) => [k, makeBinnedShot(k)])) });

test('Demo-Wand: Abweichung des Ziel-Kabinetts wird gefunden (mit geschätzter Vignettierung)', () => {
  const res = evaluate(demoProject(), demoImages());
  const t = res.targets[0];
  assert.equal(t.name, 'Kabinett 4/1');
  assert.equal(res.vignette.mode, 'auto');
  near(t.shots.R.ratio, 1.06, 0.006, 'Rot');
  near(t.shots.G.ratio, 1.0, 0.006, 'Grün');
  near(t.shots.B.ratio, 0.97, 0.006, 'Blau');
  near(t.gains.R.value, 100 / 1.06, 0.6);
  assert.ok(t.gains.B.clamped);
  near(t.others, 0.97, 0.007);
  assert.equal(res.outliers.length, 0);
});

test('Ohne Vignettierungskorrektur ist das Ergebnis verfälscht, mit Flat-Field wieder richtig', () => {
  const p = demoProject();
  p.settings.vignette = 'off';
  const off = evaluate(p, demoImages()).targets[0];
  assert.ok(Math.abs(off.shots.G.ratio - 1) > 0.01, `ohne Korrektur ${off.shots.G.ratio}`);
  // Flat-Field: gleichmäßige Fläche mit derselben Vignettierung
  const cfg = { ...DEMO, wall: rectQuad(0, 0, 1, 1), cols: 1, rows: 1, target: { col: -1, row: -1 }, ambient: 0 };
  const flatImg = makeBinnedShot('W', { cfg, noise: 0.001 });
  p.settings.vignette = 'flat';
  const fl = evaluate(p, demoImages(), { flat: makeFlat(flatImg) }).targets[0];
  near(fl.shots.G.ratio, 1.0, 0.006); near(fl.shots.R.ratio, 1.06, 0.006);
});

test('Auffälliges Referenz-Kabinett wird gemeldet', () => {
  const p = demoProject();
  p.stations[0].regions.find((r) => r.role === 'target').role = 'ref';
  const res = evaluate(p, demoImages());
  assert.equal(res.targets.length, 0);
  assert.equal(res.outliers[0].name, 'Kabinett 4/1');
  assert.equal(res.outliers[0].shot, 'R');
});

test('Warnungen: unterschiedliche Belichtung und Übersteuerung', () => {
  const imgs = demoImages();
  imgs.s1.G.exp = { ...imgs.s1.G.exp, shutter: 1 / 60 };
  imgs.s1.R.clip.fill(255);
  const res = evaluate(demoProject(), imgs);
  const kinds = res.warnings.map((w) => w.kind);
  assert.ok(kinds.includes('exposure') && kinds.includes('clip'), kinds.join());
});

test('Testmosaik und Zusammenfassen passen zusammen', () => {
  const W = 240, H = 160;
  const data = makeMosaic('G', W, H, { noise: 0 });
  const img = binMosaic({ data, raw_width: W, raw_height: H, width: W, height: H, top_margin: 0, left_margin: 0 }, { filters: 3031741620, cdesc: 'RGBG', color_data: { black: 512, maximum: 16383 } }, { maxSide: 60 });
  const st = regionStats(img, rectQuad(0.45, 0.45, 0.55, 0.55), { inset: 0 });
  near(st.mean[1], 0.6 * (1 - DEMO.vignette * 0.0), 0.02);
});
