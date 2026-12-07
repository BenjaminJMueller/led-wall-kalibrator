// Vierecke im Bild: Panels werden als Viereck markiert (Ecken in Bildkoordinaten 0…1),
// auch leicht perspektivisch verzerrt. Reihenfolge der Ecken: oben links, oben rechts, unten rechts, unten links.

export const centroid = (q) => [(q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4];

/** Rechteck als Viereck. */
export function rectQuad(x0, y0, x1, y1) {
  const [a, b] = [Math.min(x0, x1), Math.max(x0, x1)];
  const [c, d] = [Math.min(y0, y1), Math.max(y0, y1)];
  return [[a, c], [b, c], [b, d], [a, d]];
}

/**
 * Projektive Abbildung vom Einheitsquadrat auf das Viereck (Heckbert).
 * Liefert f(u, v) -> [x, y] mit f(0,0) = q[0], f(1,0) = q[1], f(1,1) = q[2], f(0,1) = q[3].
 */
export function squareToQuad(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  let a, b, c, d, e, f, g, h;
  if (Math.abs(sx) < 1e-12 && Math.abs(sy) < 1e-12) {
    a = x1 - x0; b = x2 - x1; c = x0; d = y1 - y0; e = y2 - y1; f = y0; g = 0; h = 0;
  } else {
    const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2;
    const den = dx1 * dy2 - dx2 * dy1;
    g = (sx * dy2 - dx2 * sy) / den;
    h = (dx1 * sy - sx * dy1) / den;
    a = x1 - x0 + g * x1; b = x3 - x0 + h * x3; c = x0;
    d = y1 - y0 + g * y1; e = y3 - y0 + h * y3; f = y0;
    return (u, v) => { const w = g * u + h * v + 1; return [(a * u + b * v + c) / w, (d * u + e * v + f) / w]; };
  }
  // affin (Parallelogramm): v läuft entlang q[0] -> q[3]
  return (u, v) => [c + a * u + (x3 - x0) * v, f + d * u + (y3 - y0) * v];
}

/** Viereck in cols × rows Zellen teilen (perspektivisch richtig). Zeilenweise von oben links. */
export function splitQuad(q, cols, rows) {
  const m = squareToQuad(q);
  const out = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const u0 = c / cols, u1 = (c + 1) / cols, v0 = r / rows, v1 = (r + 1) / rows;
      out.push({ col: c, row: r, quad: [m(u0, v0), m(u1, v0), m(u1, v1), m(u0, v1)] });
    }
  }
  return out;
}

/** Rand weglassen: Anteil `inset` je Seite (0,15 = 15 % links, rechts, oben, unten). Perspektivisch richtig. */
export function insetQuad(q, inset) {
  const t = Math.max(0, Math.min(0.45, inset || 0));
  if (!t) return q.map((p) => [...p]);
  const m = squareToQuad(q);
  return [m(t, t), m(1 - t, t), m(1 - t, 1 - t), m(t, 1 - t)];
}

/** Liegt der Punkt im (konvexen oder einfachen) Vieleck? */
export function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Fläche (Bildkoordinaten, mit Vorzeichen nach Umlaufsinn). */
export function polyArea(p) {
  let s = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]);
  return s / 2;
}

/** Abstand vom Bildmittelpunkt, 1 = Bildecke. aspect = Breite / Höhe in Pixeln. */
export function radiusOf(x, y, aspect = 1.5) {
  const dx = (x - 0.5) * aspect, dy = y - 0.5;
  return Math.hypot(dx, dy) / Math.hypot(0.5 * aspect, 0.5);
}

/** Viereck verschieben und auf das Bild begrenzen. */
export function moveQuad(q, dx, dy) {
  const minX = Math.min(...q.map((p) => p[0])), maxX = Math.max(...q.map((p) => p[0]));
  const minY = Math.min(...q.map((p) => p[1])), maxY = Math.max(...q.map((p) => p[1]));
  const ddx = Math.max(-minX, Math.min(1 - maxX, dx)), ddy = Math.max(-minY, Math.min(1 - maxY, dy));
  return q.map(([x, y]) => [x + ddx, y + ddy]);
}
