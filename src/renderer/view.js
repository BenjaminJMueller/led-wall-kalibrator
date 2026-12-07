// Fotoansicht in der Mitte: Messbild anzeigen (aufgehellt), Panels als Vierecke zeichnen und bearbeiten.
// Koordinaten der Vierecke: 0…1 bezogen auf das ganze Foto.
import { rectQuad, moveQuad, insetQuad, pointInPoly, centroid } from '../core/geometry.js';

const TARGET = '#ff9f0a';

/** Messbild -> Anzeigebild (sRGB-ähnlich aufgehellt, ohne Weißabgleich). */
export function renderImage(img, { showClip = true } = {}) {
  const c = document.createElement('canvas');
  c.width = img.w; c.height = img.h;
  const ctx = c.getContext('2d');
  const out = ctx.createImageData(img.w, img.h);
  // Helligkeit: 99,5 %-Wert des hellsten Kanals auf 90 % Anzeige
  const sample = [];
  const step = Math.max(1, Math.floor((img.w * img.h) / 20000));
  for (let i = 0; i < img.w * img.h; i += step) sample.push(Math.max(img.ch[0][i], img.ch[1][i], img.ch[2][i]));
  sample.sort((a, b) => a - b);
  const top = Math.max(1e-4, sample[Math.floor(sample.length * 0.995)] || 1);
  const gain = 0.9 / top;
  const lut = (v) => 255 * Math.pow(Math.max(0, Math.min(1, v * gain)), 1 / 2.2);
  const d = out.data;
  for (let i = 0, n = img.w * img.h; i < n; i++) {
    const o = i * 4;
    if (showClip && img.clip?.[i]) { d[o] = 255; d[o + 1] = 0; d[o + 2] = 60; d[o + 3] = 255; continue; }
    d[o] = lut(img.ch[0][i]); d[o + 1] = lut(img.ch[1][i]); d[o + 2] = lut(img.ch[2][i]); d[o + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
  return c;
}

/** Farbe für eine Abweichung: blau (dunkler) – weiß – orange (heller), volle Farbe bei ±range. */
export function devColor(dev, range = 0.06, alpha = 0.55) {
  const t = Math.max(-1, Math.min(1, dev / range));
  const lerp = (a, b, f) => Math.round(a + (b - a) * f);
  const [r, g, b] = t >= 0 ? [lerp(242, 255, t), lerp(242, 159, t), lerp(244, 10, t)] : [lerp(242, 61, -t), lerp(242, 139, -t), lerp(244, 255, -t)];
  return `rgba(${r},${g},${b},${alpha})`;
}

export class ImageView {
  constructor(canvas, handlers) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.h = handlers; // onCreate(quad, tool), onChange(id, quad, done), onSelect(id), onBeforeEdit()
    this.image = null; // Canvas mit dem Anzeigebild
    this.aspect = 1.5;
    this.regions = [];
    this.selected = null;
    this.tool = 'select';
    this.inset = 0.15;
    this.labels = {}; // id -> Text (z. B. Abweichung)
    this.fills = {}; // id -> Farbe
    this.empty = '';
    this.view = { s: 1, x: 0, y: 0 };
    this.drag = null;
    this.hoverCorner = null;
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    canvas.addEventListener('pointerup', (e) => this.up(e));
    canvas.addEventListener('pointercancel', (e) => this.up(e));
    canvas.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    canvas.addEventListener('dblclick', () => this.fit());
    this.resize();
  }

  setImage(canvasImg, aspect) {
    const first = !this.image || (aspect && Math.abs(aspect - this.aspect) > 1e-3);
    this.image = canvasImg;
    if (aspect) this.aspect = aspect;
    if (first) this.fit(); else this.draw();
  }

  resize() {
    const r = this.cv.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.cv.width = Math.max(1, Math.round(r.width * dpr));
    this.cv.height = Math.max(1, Math.round(r.height * dpr));
    this.dpr = dpr;
    if (!this.fitted) this.fit(); else this.draw();
  }

  /** Fotogröße in CSS-Pixeln bei Maßstab 1: Breite = 1000. */
  get base() { return [1000, 1000 / this.aspect]; }

  fit() {
    const W = this.cv.width / this.dpr, H = this.cv.height / this.dpr;
    const [bw, bh] = this.base;
    const s = Math.min((W - 48) / bw, (H - 110) / bh);
    this.view = { s: Math.max(0.05, s), x: (W - bw * s) / 2, y: (H - bh * s) / 2 + 10 };
    this.fitted = true;
    this.draw();
  }

  // Bild (0…1) <-> Bildschirm (CSS-Pixel)
  toScreen([u, v]) { const [bw, bh] = this.base; return [this.view.x + u * bw * this.view.s, this.view.y + v * bh * this.view.s]; }
  toImage(x, y) { const [bw, bh] = this.base; return [(x - this.view.x) / (bw * this.view.s), (y - this.view.y) / (bh * this.view.s)]; }
  evPos(e) { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

  cornerAt(x, y) {
    const r = this.regions.find((q) => q.id === this.selected);
    if (!r) return null;
    for (let i = 0; i < 4; i++) {
      const [sx, sy] = this.toScreen(r.quad[i]);
      if (Math.hypot(sx - x, sy - y) < 9) return { id: r.id, i };
    }
    return null;
  }
  regionAt(u, v) {
    // kleinste zuerst (Kabinette liegen in einer Wand)
    const hits = this.regions.filter((r) => pointInPoly(u, v, r.quad));
    hits.sort((a, b) => area(a.quad) - area(b.quad));
    return hits[0] || null;
  }

  down(e) {
    if (!this.image) return;
    const [x, y] = this.evPos(e);
    this.cv.setPointerCapture(e.pointerId);
    const pan = e.button === 1 || e.button === 2 || e.altKey || this.spaceDown;
    if (pan) { this.drag = { kind: 'pan', x, y, vx: this.view.x, vy: this.view.y }; document.body.classList.add('dragging'); return; }
    const [u, v] = this.toImage(x, y);
    const c = this.cornerAt(x, y);
    if (c) { this.h.onBeforeEdit?.(); this.drag = { kind: 'corner', ...c }; return; }
    if (this.tool !== 'select') { this.drag = { kind: 'create', u0: clamp01(u), v0: clamp01(v), u1: clamp01(u), v1: clamp01(v) }; return; }
    const hit = this.regionAt(u, v);
    if (hit) {
      this.selected = hit.id;
      this.h.onSelect?.(hit.id);
      this.h.onBeforeEdit?.();
      this.drag = { kind: 'move', id: hit.id, u, v, q0: hit.quad.map((p) => [...p]), moved: false };
      this.draw();
      return;
    }
    this.selected = null;
    this.h.onSelect?.(null);
    this.drag = { kind: 'pan', x, y, vx: this.view.x, vy: this.view.y };
    document.body.classList.add('dragging');
  }

  move(e) {
    const [x, y] = this.evPos(e);
    const d = this.drag;
    if (!d) {
      const c = this.cornerAt(x, y);
      this.cv.style.cursor = c ? 'move' : '';
      return;
    }
    const [u, v] = this.toImage(x, y);
    if (d.kind === 'pan') { this.view.x = d.vx + x - d.x; this.view.y = d.vy + y - d.y; this.draw(); return; }
    if (d.kind === 'create') { d.u1 = clamp01(u); d.v1 = clamp01(v); this.draw(); return; }
    const r = this.regions.find((q) => q.id === d.id);
    if (!r) return;
    if (d.kind === 'corner') {
      r.quad[d.i] = [clamp01(u), clamp01(v)];
      this.h.onChange?.(r.id, r.quad, false);
    } else if (d.kind === 'move') {
      d.moved = true;
      r.quad = moveQuad(d.q0, u - d.u, v - d.v);
      this.h.onChange?.(r.id, r.quad, false);
    }
    this.draw();
  }

  up() {
    const d = this.drag;
    this.drag = null;
    document.body.classList.remove('dragging');
    if (!d) return;
    if (d.kind === 'create') {
      const [bw, bh] = this.base;
      const wpx = Math.abs(d.u1 - d.u0) * bw * this.view.s, hpx = Math.abs(d.v1 - d.v0) * bh * this.view.s;
      if (wpx > 6 && hpx > 6) this.h.onCreate?.(rectQuad(d.u0, d.v0, d.u1, d.v1), this.tool);
      this.draw();
    } else if (d.kind === 'corner' || (d.kind === 'move' && d.moved)) {
      const r = this.regions.find((q) => q.id === d.id);
      if (r) this.h.onChange?.(r.id, r.quad, true);
    }
  }

  wheel(e) {
    e.preventDefault();
    if (!this.image) return;
    const [x, y] = this.evPos(e);
    // Trackpad: zwei Finger verschieben, Pinch (ctrlKey) zoomt; Mausrad zoomt
    if (!e.ctrlKey && Math.abs(e.deltaX) > 0 && e.deltaMode === 0 && Math.abs(e.deltaY) < 40) {
      this.view.x -= e.deltaX; this.view.y -= e.deltaY; this.draw(); return;
    }
    const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
    const s = Math.max(0.05, Math.min(40, this.view.s * f));
    const k = s / this.view.s;
    this.view.x = x - (x - this.view.x) * k;
    this.view.y = y - (y - this.view.y) * k;
    this.view.s = s;
    this.draw();
  }

  draw() {
    const { ctx, dpr } = this;
    const W = this.cv.width / dpr, H = this.cv.height / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!this.image) {
      if (this.empty) {
        ctx.fillStyle = 'rgba(235,235,245,0.5)';
        ctx.font = '13px -apple-system, "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        this.empty.split('\n').forEach((l, i) => ctx.fillText(l, W / 2, H / 2 + i * 20));
      }
      return;
    }
    const [bw, bh] = this.base;
    ctx.imageSmoothingEnabled = this.view.s * bw / this.image.width < 2;
    ctx.drawImage(this.image, this.view.x, this.view.y, bw * this.view.s, bh * this.view.s);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.strokeRect(this.view.x - 0.5, this.view.y - 0.5, bw * this.view.s + 1, bh * this.view.s + 1);

    if (this.dim) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(this.view.x, this.view.y, bw * this.view.s, bh * this.view.s); }
    const path = (q) => { ctx.beginPath(); q.forEach((p, i) => { const [x, y] = this.toScreen(p); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.closePath(); };
    for (const r of this.regions) {
      const sel = r.id === this.selected;
      const col = r.role === 'target' ? TARGET : r.role === 'off' ? 'rgba(255,255,255,0.35)' : r.role === 'wall' ? 'rgba(10,132,255,0.9)' : '#ffffff';
      if (this.fills[r.id]) { path(insetQuad(r.quad, this.inset)); ctx.fillStyle = this.fills[r.id]; ctx.fill(); }
      path(r.quad);
      ctx.setLineDash(r.role === 'ref' ? [5, 4] : r.role === 'off' ? [2, 4] : []);
      ctx.lineWidth = sel ? 2.5 : r.role === 'target' ? 2 : 1.25;
      ctx.strokeStyle = col;
      ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 3;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.setLineDash([]);
      // gemessene Fläche (ohne Rand)
      if (sel && this.inset > 0 && r.role !== 'wall') { path(insetQuad(r.quad, this.inset)); ctx.setLineDash([2, 3]); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.stroke(); ctx.setLineDash([]); }
      // Beschriftung
      let [cx, cy] = this.toScreen(centroid(r.quad));
      if (r.role === 'wall') { const [x0, y0] = this.toScreen(r.quad[0]); cx = x0 + 30; cy = y0 - 14; }
      const text = [r.name, this.labels[r.id]].filter(Boolean);
      ctx.font = `600 ${sel ? 12 : 11}px -apple-system, "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      const lw = Math.max(...text.map((t) => ctx.measureText(t).width)) + 12, lh = 16 * text.length + 4;
      ctx.fillStyle = r.role === 'target' ? 'rgba(255,159,10,0.92)' : 'rgba(20,20,22,0.72)';
      roundRect(ctx, cx - lw / 2, cy - lh / 2, lw, lh, 6); ctx.fill();
      ctx.fillStyle = r.role === 'target' ? '#1d1d1f' : '#fff';
      text.forEach((t, i) => ctx.fillText(t, cx, cy - lh / 2 + 14 + i * 16));
      if (sel) {
        for (const p of r.quad) {
          const [x, y] = this.toScreen(p);
          ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2);
          ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#0a84ff'; ctx.stroke();
        }
      }
    }
    const d = this.drag;
    if (d?.kind === 'create') {
      path(rectQuad(d.u0, d.v0, d.u1, d.v1));
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = this.tool === 'target' ? TARGET : '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
}

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const area = (q) => Math.abs((q[2][0] - q[0][0]) * (q[3][1] - q[1][1]) - (q[3][0] - q[1][0]) * (q[2][1] - q[0][1])) / 2;
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
