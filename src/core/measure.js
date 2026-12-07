// Auswertung: Mittelwerte je Panel, Vignettierung, Vergleich mit den Referenzen, neue Gain-Werte.
// Reine Rechnung ohne Oberfläche, damit sie sich testen lässt.
import { insetQuad, pointInPoly, centroid, radiusOf } from './geometry.js';
import { sameExposure } from './raw.js';

/** Aufnahmen je Standort: Rot, Grün, Blau, Weiß und Schwarz (Umgebungslicht). */
export const SHOTS = ['R', 'G', 'B', 'W', 'K'];
export const PRIMARIES = ['R', 'G', 'B'];
/** Kamerakanal, der die jeweilige Grundfarbe misst. */
export const CHANNEL = { R: 0, G: 1, B: 2 };
export const SHOT_NAMES = { R: 'Rot', G: 'Grün', B: 'Blau', W: 'Weiß', K: 'Schwarz' };

const median = (a) => {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
export { median, mean };

// ------------------------------------------------------------------ Flat-Field
/**
 * Flat-Field aus einer Aufnahme einer gleichmäßig hellen Fläche (gleiches Objektiv, gleiche Blende, gleiche Brennweite).
 * Stark geglättet (Raster grid × grid), auf die Bildmitte normiert. Liefert sample(c, x, y) -> Faktor (Mitte = 1).
 */
export function makeFlat(img, grid = [48, 32]) {
  const [GX, GY] = grid;
  const acc = [new Float64Array(GX * GY), new Float64Array(GX * GY), new Float64Array(GX * GY)];
  const n = new Float64Array(GX * GY);
  for (let y = 0; y < img.h; y++) {
    const gy = Math.min(GY - 1, Math.floor((y / img.h) * GY));
    for (let x = 0; x < img.w; x++) {
      const gx = Math.min(GX - 1, Math.floor((x / img.w) * GX));
      const i = y * img.w + x, g = gy * GX + gx;
      for (let c = 0; c < 3; c++) acc[c][g] += img.ch[c][i];
      n[g]++;
    }
  }
  const grids = acc.map((a) => a.map((v, g) => v / Math.max(1, n[g])));
  const at = (c, x, y) => {
    const fx = Math.max(0, Math.min(GX - 1, x * GX - 0.5)), fy = Math.max(0, Math.min(GY - 1, y * GY - 0.5));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(GX - 1, x0 + 1), y1 = Math.min(GY - 1, y0 + 1);
    const tx = fx - x0, ty = fy - y0, g = grids[c];
    return (g[y0 * GX + x0] * (1 - tx) + g[y0 * GX + x1] * tx) * (1 - ty) + (g[y1 * GX + x0] * (1 - tx) + g[y1 * GX + x1] * tx) * ty;
  };
  const center = [0, 1, 2].map((c) => at(c, 0.5, 0.5));
  const level = Math.max(...center);
  return {
    level, // Aussteuerung der Mitte (0…1), zur Kontrolle
    sample: (c, x, y) => {
      const v = at(c, x, y) / (center[c] || 1);
      return v > 0.05 ? v : 0.05;
    },
  };
}

// ------------------------------------------------------------------ Vignettierung aus den Referenzen
/**
 * Abfall zum Rand schätzen: log(Wert) = a[Aufnahme] + k1·r² + k2·r⁴, robust gewichtet.
 * samples: [{ r, v, group }] mit r = Abstand zur Bildmitte (1 = Ecke), group = Aufnahme (eigene Grundhelligkeit).
 * Ergebnis: { ok, k1, k2, factor(r) } oder { ok: false, reason }.
 */
export function fitVignette(samples, { minSamples = 6 } = {}) {
  const s = samples.filter((x) => x.v > 0 && Number.isFinite(x.r));
  if (s.length < minSamples) return { ok: false, reason: 'few' };
  const r2 = s.map((x) => x.r * x.r);
  if (Math.max(...r2) - Math.min(...r2) < 0.06) return { ok: false, reason: 'spread' };
  const groups = [...new Set(s.map((x) => x.group))];
  const useK2 = s.length >= 10 * groups.length && Math.max(...r2) > 0.25;
  const np = groups.length + (useK2 ? 2 : 1);
  let w = s.map(() => 1);
  let p = new Array(np).fill(0);
  for (let it = 0; it < 6; it++) {
    // Normalgleichungen
    const A = Array.from({ length: np }, () => new Array(np).fill(0)), b = new Array(np).fill(0);
    s.forEach((x, i) => {
      const row = new Array(np).fill(0);
      row[groups.indexOf(x.group)] = 1;
      row[groups.length] = x.r * x.r;
      if (useK2) row[groups.length + 1] = x.r ** 4;
      const y = Math.log(x.v);
      for (let a = 0; a < np; a++) { b[a] += w[i] * row[a] * y; for (let c = 0; c < np; c++) A[a][c] += w[i] * row[a] * row[c]; }
    });
    for (let a = 0; a < np; a++) A[a][a] += 1e-9;
    const sol = solve(A, b);
    if (!sol) return { ok: false, reason: 'singular' };
    p = sol;
    // Tukey-Gewichte: Ausreißer (z. B. ein auffälliges Panel unter den Referenzen) zählen weniger
    const res = s.map((x) => Math.log(x.v) - (p[groups.indexOf(x.group)] + p[groups.length] * x.r * x.r + (useK2 ? p[groups.length + 1] * x.r ** 4 : 0)));
    const mad = median(res.map(Math.abs)) * 1.4826 || 1e-3;
    const c = 4.685 * Math.max(mad, 0.003);
    w = res.map((e) => (Math.abs(e) < c ? (1 - (e / c) ** 2) ** 2 : 0));
  }
  const k1 = p[groups.length], k2 = useK2 ? p[groups.length + 1] : 0;
  return { ok: true, k1, k2, factor: (r) => Math.exp(k1 * r * r + k2 * r ** 4) };
}

/** Lineares Gleichungssystem (Gauß mit Pivotsuche). */
export function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-14) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

// ------------------------------------------------------------------ Messung in einem Viereck
/**
 * Mittelwerte im Viereck (ohne Rand). Optional: Schwarzbild abziehen, Flat-Field oder Vignettierung herausrechnen.
 * Rückgabe: { mean: [R,G,B], std: [R,G,B] (relativ), n, clip (Anteil Blöcke mit übersteuerten Pixeln), center, radius }
 */
export function regionStats(img, quad, { inset = 0.15, dark = null, flat = null, vignette = null } = {}) {
  const poly = insetQuad(quad, inset);
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  const x0 = Math.max(0, Math.floor(Math.min(...xs) * img.w)), x1 = Math.min(img.w - 1, Math.ceil(Math.max(...xs) * img.w));
  const y0 = Math.max(0, Math.floor(Math.min(...ys) * img.h)), y1 = Math.min(img.h - 1, Math.ceil(Math.max(...ys) * img.h));
  const aspect = (img.width || img.w) / (img.height || img.h);
  const s = [0, 0, 0], s2 = [0, 0, 0];
  let n = 0, clipped = 0;
  const darkOk = dark && dark.w === img.w && dark.h === img.h;
  for (let y = y0; y <= y1; y++) {
    const v = (y + 0.5) / img.h;
    for (let x = x0; x <= x1; x++) {
      const u = (x + 0.5) / img.w;
      if (!pointInPoly(u, v, poly)) continue;
      const i = y * img.w + x;
      const vf = vignette ? vignette(radiusOf(u, v, aspect)) : 1;
      for (let c = 0; c < 3; c++) {
        let val = img.ch[c][i];
        if (darkOk) val -= dark.ch[c][i];
        val /= vf * (flat ? flat.sample(c, u, v) : 1);
        s[c] += val; s2[c] += val * val;
      }
      if (img.clip?.[i]) clipped++;
      n++;
    }
  }
  const m = s.map((x) => (n ? x / n : NaN));
  const sd = s2.map((x, c) => (n > 1 ? Math.sqrt(Math.max(0, x / n - m[c] * m[c])) / Math.abs(m[c] || 1) : 0));
  const [cx, cy] = centroid(quad);
  return { mean: m, std: sd, n, clip: n ? clipped / n : 0, center: [cx, cy], radius: radiusOf(cx, cy, aspect) };
}

// ------------------------------------------------------------------ Neue Werte für VMP
/**
 * Gain für eine Grundfarbe. current = eingestellter Wert (z. B. 100 %), ratio = Ziel / Referenz.
 * Nur Absenken ist sicher möglich: liegt der neue Wert über max, wird er auf max gesetzt und der Rest der Wand
 * müsste um `others` (Faktor) abgesenkt werden.
 */
export function gainFor(current, ratio, max = 100, deadband = 0.005) {
  if (!(ratio > 0) || !(current > 0)) return { value: current, clamped: false, others: 1 };
  // Abweichungen unter 0,5 % liegen im Rahmen der Messgenauigkeit: nichts ändern
  if (Math.abs(ratio - 1) < deadband) return { value: current, clamped: false, others: 1, keep: true };
  const v = current / ratio;
  if (v <= max) return { value: v, clamped: false, others: 1 };
  return { value: max, clamped: true, others: max / v };
}

// ------------------------------------------------------------------ Gesamtauswertung
/**
 * project.stations: [{ id, name, round, regions: [{ id, name, role: 'target'|'ref'|'off', quad }] }]
 * images: { [stationId]: { R?, G?, B?, W?, K?: { w, h, ch, clip, exp } } }
 * opts: { inset, vignette: 'off'|'auto'|'flat', flat (aus makeFlat), round, current: { [name]: {R,G,B} }, max }
 */
export function evaluate(project, images, opts = {}) {
  const inset = opts.inset ?? project.settings?.inset ?? 0.15;
  const round = opts.round ?? project.round ?? 0;
  const stations = project.stations.filter((s) => (s.round || 0) === round);
  const warnings = [];
  const warn = (kind, text, extra = {}) => warnings.push({ kind, text, ...extra });

  // 1) Belichtung: alle Aufnahmen gleich?
  const files = [];
  for (const st of stations) for (const k of SHOTS) if (images[st.id]?.[k]) files.push({ st, k, img: images[st.id][k] });
  const refExp = files.find((f) => f.k !== 'K')?.img.exp || files[0]?.img.exp;
  const odd = files.filter((f) => f.img.exp && refExp && !sameExposure(f.img.exp, refExp));
  if (odd.length) warn('exposure', 'Nicht alle Aufnahmen haben dieselbe Belichtung (ISO, Zeit, Blende). Helligkeiten lassen sich dann nicht vergleichen.', { files: odd.map((f) => `${f.st.name} · ${SHOT_NAMES[f.k]}`) });
  const shapes = new Set(files.map((f) => `${f.img.w}x${f.img.h}`));
  if (shapes.size > 1) warn('size', 'Die Aufnahmen haben unterschiedliche Bildgrößen. Alle Fotos mit derselben Kamera und Einstellung machen.');

  // 2) Vignettierung
  let vig = null, vigInfo = { mode: 'off' };
  const wantVig = opts.vignette ?? project.settings?.vignette ?? 'auto';
  const flat = wantVig === 'flat' ? opts.flat : null;
  if (wantVig === 'flat') {
    vigInfo = flat ? { mode: 'flat' } : { mode: 'off', reason: 'noflat' };
    if (!flat) warn('flat', 'Flat-Field gewählt, aber keine Flat-Field-Aufnahme geladen. Es wird ohne Korrektur gerechnet.');
  } else if (wantVig === 'auto') {
    const samples = [];
    for (const st of stations) {
      for (const k of PRIMARIES) {
        const img = images[st.id]?.[k];
        if (!img) continue;
        for (const rg of st.regions) {
          if (rg.role !== 'ref') continue;
          const r = regionStats(img, rg.quad, { inset, dark: images[st.id]?.K });
          if (r.n && !(r.clip > 0)) samples.push({ r: r.radius, v: r.mean[CHANNEL[k]], group: k });
        }
      }
    }
    const fit = fitVignette(samples, { minSamples: 6 });
    if (fit.ok) {
      vig = fit.factor;
      vigInfo = { mode: 'auto', k1: fit.k1, k2: fit.k2, edge: fit.factor(1) };
    } else vigInfo = { mode: 'off', reason: fit.reason };
  }

  // 3) Messwerte je Viereck und Aufnahme
  const measured = []; // { station, region, shot, stats }
  for (const st of stations) {
    for (const k of SHOTS) {
      if (k === 'K') continue;
      const img = images[st.id]?.[k];
      if (!img) continue;
      for (const rg of st.regions) {
        if (rg.role !== 'target' && rg.role !== 'ref') continue;
        const stats = regionStats(img, rg.quad, { inset, dark: images[st.id]?.K, flat, vignette: vig });
        if (!stats.n) continue;
        measured.push({ station: st, region: rg, shot: k, stats });
      }
    }
  }
  if (vigInfo.mode === 'off') {
    const far = measured.filter((m) => m.stats.radius > 0.35);
    if (far.length) warn('radius', 'Einige Panels liegen weit außerhalb der Bildmitte. Ohne Flat-Field oder Vignettierungs-Schätzung kann das Ergebnis dort um einige Prozent zu dunkel sein.');
  }
  if (measured.some((m) => m.stats.clip > 0.002)) warn('clip', 'Übersteuert: In mindestens einem Panel sind Sensorpixel am Anschlag. Kürzer belichten oder Blende schließen.', { regions: [...new Set(measured.filter((m) => m.stats.clip > 0.002).map((m) => m.region.name))] });

  // 4) Je Aufnahme: Referenzwert und Abweichung jedes Panels
  const targetNames = [...new Set(stations.flatMap((s) => s.regions.filter((r) => r.role === 'target').map((r) => r.name)))];
  const byShot = {};
  for (const k of SHOTS) {
    if (k === 'K') continue;
    const ms = measured.filter((m) => m.shot === k);
    if (!ms.length) continue;
    const refs = ms.filter((m) => m.region.role === 'ref' && !targetNames.includes(m.region.name));
    const refVec = [0, 1, 2].map((c) => (refs.length >= 3 ? median : mean)(refs.map((m) => m.stats.mean[c])));
    const p = CHANNEL[k];
    const refVals = p != null ? refs.map((m) => m.stats.mean[p]) : [];
    const spread = refVals.length > 1 ? Math.sqrt(mean(refVals.map((v) => (v / mean(refVals) - 1) ** 2))) : null;
    byShot[k] = { ref: refVec, refN: refs.length, spread, regions: ms.map((m) => ({ station: m.station.id, region: m.region.id, name: m.region.name, role: m.region.role, stats: m.stats, dev: m.stats.mean.map((v, c) => v / refVec[c] - 1) })) };
    if (p != null) {
      const lvl = refVec[p];
      if (lvl < 0.02) warn('dark', `${SHOT_NAMES[k]}: sehr wenig Signal (unter 2 % des Sensorbereichs). Länger belichten oder Blende öffnen, sonst rauscht die Messung.`);
      if (spread != null && spread > 0.03 && refs.length >= 3) warn('spread', `${SHOT_NAMES[k]}: Die Referenz-Panels unterscheiden sich untereinander um ${(spread * 100).toFixed(1)} %. Die Referenz ist damit unsicher.`);
    }
    if (!refs.length) warn('noref', `${SHOT_NAMES[k]}: Keine Referenz-Panels markiert.`);
  }

  // 5) Ziel-Panels: Verhältnis je Grundfarbe und neue Werte
  const max = opts.max ?? (project.settings?.unit === 'steps' ? 255 : 100);
  const targets = targetNames.map((name) => {
    const out = { name, shots: {}, gains: {}, others: 1 };
    for (const k of Object.keys(byShot)) {
      const own = byShot[k].regions.filter((r) => r.name === name);
      if (!own.length || !byShot[k].refN) continue;
      const vec = [0, 1, 2].map((c) => mean(own.map((r) => r.stats.mean[c])));
      const ratioVec = vec.map((v, c) => v / byShot[k].ref[c]);
      const p = CHANNEL[k];
      const sh = { value: vec, ratioVec, std: own[0].stats.std, n: own.reduce((s, r) => s + r.stats.n, 0), radius: own[0].stats.radius };
      if (p != null) {
        sh.ratio = ratioVec[p];
        // Farbton: Verhältnis der Nebenkanäle zum Hauptkanal, verglichen mit den Referenzen
        const hue = [0, 1, 2].filter((c) => c !== p && byShot[k].ref[c] > 0.002 * byShot[k].ref[p]).map((c) => ratioVec[c] / ratioVec[p] - 1);
        sh.hue = hue.length ? hue.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0) : 0;
        if (Math.abs(sh.hue) > 0.03) warn('hue', `${name}, ${SHOT_NAMES[k]}: Der Farbton weicht ab (${(sh.hue * 100).toFixed(1)} % in den Nebenkanälen). Die Helligkeit lässt sich angleichen, der Farbort braucht ein Colorimeter.`, { target: name });
        const cur = Number(opts.current?.[name]?.[k] ?? project.current?.[name]?.[k] ?? max);
        const g = gainFor(cur, sh.ratio, max);
        out.gains[k] = { current: cur, ...g };
        out.others = Math.min(out.others, g.others);
      } else sh.ratio = mean(ratioVec);
      out.shots[k] = sh;
    }
    return out;
  });

  // 6) Auffällige Referenzen (z. B. weiteres Panel, das nicht passt): größte Abweichung je Name
  const outliers = [];
  const names = [...new Set(measured.filter((m) => m.region.role === 'ref').map((m) => m.region.name))];
  for (const name of names) {
    let worst = 0, shot = null;
    for (const k of PRIMARIES) {
      const rs = byShot[k]?.regions.filter((r) => r.name === name) || [];
      for (const r of rs) { const d = r.dev[CHANNEL[k]]; if (Math.abs(d) > Math.abs(worst)) { worst = d; shot = k; } }
    }
    if (Math.abs(worst) > 0.03) outliers.push({ name, dev: worst, shot });
  }
  outliers.sort((a, b) => Math.abs(b.dev) - Math.abs(a.dev));

  return { round, inset, vignette: vigInfo, byShot, targets, outliers, warnings, measuredCount: measured.length };
}

/** Prozent mit Vorzeichen: +4,2 % */
export function pct(x, d = 1, locale = 'de-DE') {
  if (!Number.isFinite(x)) return '–';
  const v = x * 100;
  return `${v > 0.05 ? '+' : v < -0.05 ? '−' : '±'}${Math.abs(v).toLocaleString(locale, { minimumFractionDigits: d, maximumFractionDigits: d })} %`;
}
