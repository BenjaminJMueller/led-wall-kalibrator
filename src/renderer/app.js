// Hauptfenster: Zustand, Bedienlogik, Auswertung.
import { newProject, migrateProject, newStation, stationsOf, addRegion, startRound, splitWall, ROLE_NAMES } from '../shared/project.js';
import { evaluate, makeFlat, SHOTS, PRIMARIES, SHOT_NAMES, CHANNEL, pct } from '../core/measure.js';
import { splitQuad, radiusOf, centroid } from '../core/geometry.js';
import { shutterText } from '../core/raw.js';
import { makeBinnedShot, demoCells, DEMO } from '../core/synth.js';
import { ImageView, renderImage, devColor } from './view.js';
import { decodeRaw, isRaw, RAW_EXTENSIONS } from './decode.js';
import { makeBrowserStub } from './stub.js';
import { icon, hydrateIcons } from './icons.js';
import { tr, setLang, getLang, locale, LANGS, translateDom } from '../shared/i18n.js';

const api = window.api || makeBrowserStub();
const $ = (s) => document.querySelector(s);
// Texte und diese Attribute laufen durch tr(): Deutsch bleibt unverändert, Englisch wird nachgeschlagen.
const TR_ATTRS = new Set(['data-tip', 'aria-label', 'title', 'placeholder']);
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : TR_ATTRS.has(k) ? tr(v) : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(typeof k === 'string' ? tr(k) : String(k)));
  return e;
};

// ------------------------------------------------------------------ Zustand
const S = {
  project: newProject(),
  projectPath: null,
  dirty: false,
  mode: 'shoot',
  stationId: null,
  shot: 'R',
  regionId: null,
  view: 'photo',
  tool: 'select',
  showClip: true,
  images: {}, // stationId -> { R: img, … }
  status: {}, // stationId -> { R: 'loading' | 'ok' | Fehlertext }
  flat: null, // { path, img, model }
  result: null,
  results: [], // je Runde
  displays: [],
  patternOn: false,
  patternColor: 'W',
  ui: {},
};
const undoStack = [], redoStack = [];
const P = () => S.project;
const stations = () => stationsOf(P());
const station = () => stations().find((s) => s.id === S.stationId) || stations()[0];
const region = () => station()?.regions.find((r) => r.id === S.regionId);
const nf = (n, d = 1) => Number(n).toLocaleString(locale(), { minimumFractionDigits: d, maximumFractionDigits: d });
const unitMax = () => (P().settings.unit === 'steps' ? 255 : 100);
const unitText = () => (P().settings.unit === 'steps' ? '' : ' %');

function snapshot() {
  const p = P();
  return JSON.stringify({ stations: p.stations, current: p.current, settings: p.settings, round: p.round, rounds: p.rounds, nextRegion: p.nextRegion, nextStation: p.nextStation });
}
function pushUndo() {
  undoStack.push({ snap: snapshot(), stationId: S.stationId, regionId: S.regionId });
  if (undoStack.length > 200) undoStack.shift();
  redoStack.length = 0;
}
function restore(entry) {
  Object.assign(S.project, JSON.parse(entry.snap));
  S.stationId = entry.stationId;
  S.regionId = entry.regionId;
  markDirty();
  ensureImages();
  scheduleEval();
  refresh();
}
function undo() {
  if (!undoStack.length) return toast('Nichts rückgängig zu machen');
  redoStack.push({ snap: snapshot(), stationId: S.stationId, regionId: S.regionId });
  restore(undoStack.pop());
}
function redo() {
  if (!redoStack.length) return;
  undoStack.push({ snap: snapshot(), stationId: S.stationId, regionId: S.regionId });
  restore(redoStack.pop());
}

// ------------------------------------------------------------------ Dateien laden
const fileName = (p) => String(p).split(/[\\/]/).pop();
/** Farbe aus dem Dateinamen raten: …_rot.ARW, R.ARW, red, gruen, blau, weiss, schwarz … */
export function guessShot(name) {
  const n = fileName(name).toLowerCase().replace(/\.[^.]+$/, '');
  const tests = [
    ['K', /(^|[^a-z])(k|schwarz|black|dunkel|dark|aus|off)([^a-z]|$)/],
    ['W', /(^|[^a-z])(w|weiss|weiß|white)([^a-z]|$)/],
    ['R', /(^|[^a-z])(r|rot|red)([^a-z]|$)/],
    ['G', /(^|[^a-z])(g|gruen|grün|green)([^a-z]|$)/],
    ['B', /(^|[^a-z])(b|blau|blue)([^a-z]|$)/],
  ];
  for (const [k, re] of tests) if (re.test(n)) return k;
  return null;
}

async function readImage(path) {
  if (path.startsWith('demo:')) {
    const k = path.slice(5);
    return makeBinnedShot(k === 'FLAT' ? 'W' : k, k === 'FLAT' ? { cfg: { ...DEMO, wall: [[0, 0], [1, 0], [1, 1], [0, 1]], cols: 1, rows: 1, target: { col: -1, row: -1 }, ambient: 0 } } : {});
  }
  const bytes = await api.readFile(path);
  return decodeRaw(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
}

const loading = new Map(); // "station/shot" -> Promise
async function loadShot(st, k) {
  const path = st.files[k];
  const key = `${st.id}/${k}`;
  if (!path) return;
  if (S.images[st.id]?.[k]?.path === path) return;
  if (loading.get(key)?.path === path) return loading.get(key).p;
  (S.status[st.id] ||= {})[k] = 'loading';
  renderSidebar();
  const p = (async () => {
    try {
      const img = await readImage(path);
      img.path = path;
      if (st.files[k] !== path) return; // inzwischen ersetzt
      (S.images[st.id] ||= {})[k] = img;
      S.status[st.id][k] = 'ok';
      delete img.display;
    } catch (err) {
      console.warn('RAW:', path, err);
      S.status[st.id][k] = `${tr('Konnte nicht gelesen werden')}: ${err.message || err}`;
      if (S.images[st.id]) delete S.images[st.id][k];
    } finally {
      loading.delete(key);
      busyUpdate();
      scheduleEval();
      refresh();
    }
  })();
  loading.set(key, { path, p });
  busyUpdate();
  return p;
}
/** Alle Fotos des Projekts laden, die noch fehlen (nacheinander, um Speicher zu schonen). */
let ensuring = null;
function ensureImages() {
  if (ensuring) { ensuring.again = true; return; }
  ensuring = { again: false };
  (async () => {
    do {
      ensuring.again = false;
      for (const st of P().stations) {
        for (const k of SHOTS) {
          if (!st.files[k]) { if (S.images[st.id]) delete S.images[st.id][k]; if (S.status[st.id]) delete S.status[st.id][k]; continue; }
          if (S.images[st.id]?.[k]?.path !== st.files[k] && !String(S.status[st.id]?.[k] || '').startsWith(tr('Konnte nicht gelesen werden'))) await loadShot(st, k);
        }
      }
      if (P().flat && S.flat?.path !== P().flat) await loadFlat(P().flat);
    } while (ensuring.again);
    ensuring = null;
  })();
}
function busyUpdate() {
  const n = loading.size;
  $('#busy').classList.toggle('hidden', !n);
  $('#busyText').textContent = n ? tr(n === 1 ? 'RAW-Foto wird gelesen …' : `${n} RAW-Fotos werden gelesen …`) : '';
}

/** Dateien einem Standort zuordnen: Farbe aus dem Namen, sonst der Reihe nach auf freie Plätze. */
function assignFiles(st, paths, onlyShot = null) {
  const raw = paths.filter((p) => isRaw(p) || p.startsWith('demo:'));
  if (raw.length < paths.length) toast('Nur RAW-Dateien (z. B. ARW, DNG, CR2, NEF) lassen sich verwenden.');
  if (!raw.length) return;
  pushUndo();
  const taken = new Set();
  const plan = [];
  if (onlyShot) plan.push([onlyShot, raw[0]]);
  else {
    const rest = [];
    for (const p of raw) { const k = guessShot(p); if (k && !taken.has(k)) { taken.add(k); plan.push([k, p]); } else rest.push(p); }
    for (const p of rest) {
      const k = SHOTS.find((x) => !taken.has(x) && !st.files[x]) || SHOTS.find((x) => !taken.has(x));
      if (!k) break;
      taken.add(k); plan.push([k, p]);
    }
  }
  for (const [k, p] of plan) st.files[k] = p;
  S.stationId = st.id;
  S.shot = plan[0]?.[0] || S.shot;
  markDirty();
  ensureImages();
  if (S.mode === 'shoot') setMode('mark');
  refresh();
  if (plan.length > 1) toast(`${plan.length} Fotos zugeordnet: ${plan.map(([k]) => tr(SHOT_NAMES[k])).join(', ')}. Bitte prüfen.`);
}

async function chooseFiles(st = station(), onlyShot = null) {
  const files = await api.openDialog({
    title: onlyShot ? `${tr('RAW-Foto')}: ${tr(SHOT_NAMES[onlyShot])}` : tr('RAW-Fotos laden (Rot, Grün, Blau, optional Weiß und Schwarz)'),
    filters: [{ name: 'RAW', extensions: [...RAW_EXTENSIONS, ...RAW_EXTENSIONS.map((x) => x.toUpperCase())] }],
    properties: onlyShot ? ['openFile'] : ['openFile', 'multiSelections'],
  });
  if (files?.length) assignFiles(st, files, onlyShot);
}

function removeShot(st, k) {
  pushUndo();
  delete st.files[k];
  if (S.images[st.id]) delete S.images[st.id][k];
  if (S.status[st.id]) delete S.status[st.id][k];
  markDirty(); scheduleEval(); refresh();
}

async function loadFlat(path) {
  try {
    const img = await readImage(path);
    S.flat = { path, img, model: makeFlat(img) };
    if (img.peak > 0.985 || img.clip?.some((x) => x)) toast('Flat-Field ist übersteuert. Bitte kürzer belichten.');
  } catch (err) {
    S.flat = null;
    toast(`Flat-Field konnte nicht gelesen werden: ${err.message}`);
  }
  scheduleEval(); refresh();
}
async function chooseFlat() {
  const files = await api.openDialog({ title: tr('Flat-Field-Aufnahme wählen (gleichmäßig helle Fläche, gleiches Objektiv und gleiche Blende)'), filters: [{ name: 'RAW', extensions: [...RAW_EXTENSIONS, ...RAW_EXTENSIONS.map((x) => x.toUpperCase())] }], properties: ['openFile'] });
  if (!files?.[0]) return;
  pushUndo();
  P().flat = files[0];
  P().settings.vignette = 'flat';
  markDirty();
  await loadFlat(files[0]);
}

// ------------------------------------------------------------------ Auswertung
let evalTimer = 0;
function scheduleEval(delay = 60) {
  clearTimeout(evalTimer);
  evalTimer = setTimeout(runEval, delay);
}
function runEval() {
  const p = P();
  const opts = { flat: S.flat?.path === p.flat ? S.flat?.model : null };
  S.results = p.rounds.map((_, i) => (p.stations.some((s) => (s.round || 0) === i) ? evaluate(p, S.images, { ...opts, round: i }) : null));
  S.result = S.results[p.round];
  refresh(true);
}

// ------------------------------------------------------------------ Panels
function onCreate(quad, tool) {
  const st = station();
  if (!st) return;
  pushUndo();
  if (tool === 'wall') {
    const wall = addRegion(P(), st, quad, 'wall', tr('Wand'));
    wall.grid = [...(S.ui.lastGrid || [4, 2])];
    splitWall(P(), st, wall, splitQuad);
    S.regionId = wall.id;
    toast(`Wand in ${wall.grid[0]} × ${wall.grid[1]} Kabinette geteilt. Raster rechts anpassen, Ziel-Kabinett anklicken und „Ziel“ wählen.`);
  } else {
    const r = addRegion(P(), st, quad, tool === 'target' ? 'target' : 'ref');
    S.regionId = r.id;
    if (tool === 'target') setTool('ref');
  }
  markDirty(); scheduleEval(); refresh();
}
function onChange(id, quad, done) {
  const st = station();
  const r = st?.regions.find((x) => x.id === id);
  if (!r) return;
  r.quad = quad.map((q) => [...q]);
  if (r.role === 'wall' && done) splitWall(P(), st, r, splitQuad);
  if (done) { markDirty(); scheduleEval(); refresh(); }
}
function setRole(r, role) {
  if (!r || r.role === role) return;
  pushUndo();
  // Gleicher Name an allen Standorten dieser Runde: gleiche Rolle
  for (const st of stations()) for (const x of st.regions) if (x.name === r.name && x.role !== 'wall') x.role = role;
  markDirty(); scheduleEval(); refresh();
}
function setRoleByName(name, role) {
  const r = stations().flatMap((s) => s.regions).find((x) => x.name === name);
  setRole(r, role);
}
function renameRegion(r, name) {
  name = name.trim();
  if (!name || name === r.name) return;
  pushUndo();
  if (P().current[r.name] && !P().current[name]) { P().current[name] = P().current[r.name]; }
  r.name = name;
  markDirty(); scheduleEval(); refresh();
}
function deleteRegion(r = region()) {
  const st = station();
  if (!r || !st) return;
  pushUndo();
  st.regions = st.regions.filter((x) => x !== r && !(r.role === 'wall' && x.wall === r.id));
  S.regionId = null;
  markDirty(); scheduleEval(); refresh();
}
function setGrid(wall, cols, rows) {
  pushUndo();
  wall.grid = [Math.max(1, Math.min(40, cols | 0)), Math.max(1, Math.min(20, rows | 0))];
  S.ui.lastGrid = [...wall.grid];
  splitWall(P(), station(), wall, splitQuad);
  markDirty(); scheduleEval(); refresh();
}
function copyRegionsFrom(src) {
  const st = station();
  if (!src || src === st) return;
  pushUndo();
  const map = new Map();
  st.regions = src.regions.map((r) => { const id = `R${P().nextRegion++}`; map.set(r.id, id); return { ...r, id, quad: r.quad.map((q) => [...q]) }; });
  for (const r of st.regions) if (r.wall) r.wall = map.get(r.wall) || r.wall;
  markDirty(); scheduleEval(); refresh();
  toast(`Panels von ${src.name} übernommen`);
}

// ------------------------------------------------------------------ Standorte und Runden
function addStation() {
  pushUndo();
  const st = newStation(P());
  P().stations.push(st);
  S.stationId = st.id;
  S.regionId = null;
  markDirty(); refresh();
  toast(`${st.name} angelegt. Fotos laden oder hierher ziehen.`);
}
function removeStation(st) {
  if (stations().length <= 1) return toast('Mindestens ein Standort bleibt.');
  pushUndo();
  P().stations = P().stations.filter((x) => x !== st);
  delete S.images[st.id];
  if (S.stationId === st.id) S.stationId = stations()[0]?.id;
  markDirty(); scheduleEval(); refresh();
}
function renameStation(st, name) {
  name = name.trim();
  if (!name || name === st.name) return;
  pushUndo(); st.name = name; markDirty(); refresh();
}
function selectStation(id, shot) {
  S.stationId = id;
  if (shot) S.shot = shot;
  const st = station();
  if (!st.files[S.shot]) S.shot = SHOTS.find((k) => st.files[k]) || S.shot;
  S.regionId = null;
  refresh();
}
function setRound(i) {
  P().round = i;
  S.stationId = stations()[0]?.id;
  S.regionId = null;
  markDirty(); scheduleEval(); refresh();
}

/** Neue Werte übernehmen und Kontrollmessung beginnen. */
function applyAndCheck() {
  const res = S.result;
  if (!res?.targets.length) return toast('Noch kein Ergebnis.');
  pushUndo();
  const applied = {};
  for (const t of res.targets) applied[t.name] = Object.fromEntries(Object.entries(t.gains).map(([k, g]) => [k, roundGain(g.value)]));
  startRound(P(), applied);
  S.stationId = stations()[0]?.id;
  S.regionId = null;
  markDirty(); scheduleEval();
  setMode('shoot');
  toast('Kontrollmessung: gleiche Standorte und Panels, neue Fotos mit denselben Einstellungen aufnehmen.');
}
const roundGain = (v) => (P().settings.unit === 'steps' ? Math.round(v) : Math.round(v * 10) / 10);

// ------------------------------------------------------------------ Testbild
async function setPattern(color, on = true) {
  S.patternColor = color;
  if (!on) {
    await api.closePattern();
    S.patternOn = false;
  } else {
    const d = S.displays.find((x) => x.id === P().pattern.displayId) || S.displays.find((x) => !x.primary);
    if (!d) { toast('Kein zweiter Bildschirm gefunden. Den Ausgang zur LED-Wand anschließen oder das Testbild in VMP verwenden.'); refresh(); return; }
    P().pattern.displayId = d.id;
    const r = await api.openPattern(d.id, color, P().pattern.level);
    S.patternOn = !!r?.ok;
    if (!r?.ok) toast(r?.error || 'Testbild konnte nicht geöffnet werden.');
  }
  $('#btnPattern').classList.toggle('on', S.patternOn);
  $('#btnPattern').setAttribute('aria-pressed', String(S.patternOn));
  refresh();
}

// ------------------------------------------------------------------ Darstellung
const view = new ImageView($('#view'), {
  onCreate, onChange,
  onSelect: (id) => { S.regionId = id; refresh(true); },
  onBeforeEdit: () => pushUndo(),
});

function setMode(m) {
  S.mode = m;
  document.body.classList.remove('mode-shoot', 'mode-mark', 'mode-result', 'mode-check');
  document.body.classList.add(`mode-${m}`);
  try { localStorage.setItem('ledcal.mode', m); } catch { /* egal */ }
  refresh();
}
function setTool(t) {
  S.tool = t;
  view.tool = t;
  for (const [id, k] of [['#toolSelect', 'select'], ['#toolTarget', 'target'], ['#toolRef', 'ref'], ['#toolWall', 'wall']]) {
    $(id).classList.toggle('on', t === k);
    $(id).setAttribute('aria-pressed', String(t === k));
  }
  document.body.classList.toggle('tool-draw', t !== 'select');
  renderGuide();
}

const put = (sel, ...kids) => {
  const host = $(sel), a = document.activeElement;
  const keep = a?.id && host.contains(a) ? a.id : null;
  host.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));
  if (keep) document.getElementById(keep)?.focus({ preventScroll: true });
};
function infoBtn(tip) {
  const b = el('button', { class: 'info', 'data-tip': tip, 'aria-label': 'Info', type: 'button' });
  b.innerHTML = icon('info', 14);
  return b;
}
const ic = (name, size = 16) => el('span', { html: icon(name, size), style: 'display:contents' });
function r(label, control, { sub, tip, cls = '' } = {}) {
  const sw = control?.classList?.contains('switch');
  return el('div', { class: `r ${sw ? 'sw' : ''} ${cls}` },
    el('div', { class: 'lbl' }, el('span', {}, label, sub ? el('span', { class: 'sub' }, sub) : null), tip ? infoBtn(tip) : null),
    el('div', { class: 'ctl' }, control));
}
const group = (...rows) => el('div', { class: 'group' }, ...rows.flat().filter(Boolean));
const gtitle = (text, ...actions) => el('div', { class: 'g-title' }, el('span', {}, text), actions.length ? el('div', { class: 'actions' }, ...actions.filter(Boolean)) : null);
function iconBtn(name, tip, onclick, { disabled = false, on = false, id } = {}) {
  return el('button', { class: `icon-btn ${on ? 'on' : ''}`, 'data-tip': tip, 'aria-label': tip, onclick, disabled, id, html: icon(name) });
}
function select(options, value, onchange, attrs = {}) {
  return el('select', { ...attrs, onchange: (e) => onchange(e.target.value) }, ...options.map(([v, l]) => el('option', { value: v, selected: String(v) === String(value) }, l)));
}
function rangeCtl(value, min, max, step, fmt, oninput, onchange) {
  const out = el('output', {}, fmt(value));
  const pctv = (v) => `${((v - min) / (max - min)) * 100}%`;
  const rg = el('input', { type: 'range', min, max, step, value, style: `--p:${pctv(value)}`,
    oninput: (e) => { const v = Number(e.target.value); e.target.style.setProperty('--p', pctv(v)); out.textContent = fmt(v); oninput?.(v); },
    onchange: (e) => onchange(Number(e.target.value)) });
  return el('div', { class: 'range' }, el('div', { class: 'slider' }, rg), out);
}
function seg(options, value, onchange, cls = '') {
  return el('div', { class: `seg ${cls}` }, ...options.map(([v, l, tip]) => el('button', { class: v === value ? 'on' : '', 'data-tip': tip, onclick: () => onchange(v) }, l)));
}
function note(text, kind = 'warn', iconName = kind === 'info' ? 'info' : kind === 'ok' ? 'checkCircle' : 'alert') {
  return el('div', { class: `res-note ${kind}` }, ic(iconName, 14), el('span', {}, text));
}

function refresh(light = false) {
  renderModes();
  renderDocState();
  renderSidebar();
  renderStage();
  if (!light || !document.activeElement?.closest('.inspector input')) renderPanes();
  renderGuide();
}

function renderModes() {
  const st = stations();
  const hasPhotos = st.some((s) => PRIMARIES.some((k) => s.files[k]));
  const hasTarget = st.some((s) => s.regions.some((r) => r.role === 'target'));
  const done = { shoot: hasPhotos, mark: hasTarget && st.some((s) => s.regions.some((r) => r.role === 'ref')), result: !!S.result?.targets.some((t) => Object.keys(t.gains).length), check: P().round > 0 };
  document.querySelectorAll('#modes button').forEach((b) => {
    b.classList.toggle('on', b.dataset.mode === S.mode);
    b.classList.toggle('done', !!done[b.dataset.mode] && b.dataset.mode !== S.mode);
  });
}
function renderDocState() {
  $('#projectName').textContent = P().name === 'Neue Messung' ? tr('Neue Messung') : P().name;
  $('#docState').textContent = tr(S.dirty ? (S.projectPath ? 'Bearbeitet' : 'Automatisch gesichert') : S.projectPath ? 'Gespeichert' : '');
}

// ---------- Seitenleiste
function renderSidebar() {
  const p = P();
  put('#roundBar', p.rounds.length > 1 ? el('div', { class: 'round-bar' },
    select(p.rounds.map((x, i) => [i, i === 0 ? tr('Messung') : `${tr('Kontrolle')} ${i}`]), p.round, (v) => setRound(Number(v)), { 'aria-label': 'Runde' })) : el('div', { class: 'side-label' }, tr('Standorte')));
  put('#stationList', stations().map((st) => {
    const active = st.id === station()?.id;
    const n = st.regions.filter((r) => r.role === 'target' || r.role === 'ref').length;
    return el('div', { class: `st-row ${active ? 'active' : ''}`, onclick: (e) => { if (!e.target.closest('button, input')) selectStation(st.id); } },
      el('div', { class: 'st-head' },
        el('span', { class: 'name', ondblclick: (e) => editName(e.target, st.name, (v) => renameStation(st, v)) }, st.name),
        el('span', { class: 'sub' }, n ? `${n} ${tr(n === 1 ? 'Panel' : 'Panels')}` : ''),
        iconBtn('trash', 'Standort entfernen', () => removeStation(st))),
      el('div', { class: 'chips' }, ...SHOTS.map((k) => {
        const stt = S.status[st.id]?.[k];
        const cls = ['chip', st.files[k] ? 'has' : '', stt === 'loading' ? 'loading' : '', stt && stt !== 'ok' && stt !== 'loading' ? 'err' : '', active && S.shot === k && st.files[k] ? 'cur' : ''].join(' ');
        const tip = st.files[k] ? `${tr(SHOT_NAMES[k])}: ${fileName(st.files[k])}${stt && stt !== 'ok' && stt !== 'loading' ? ` · ${stt}` : ''}` : `${tr(SHOT_NAMES[k])}: ${tr('noch kein Foto, klicken zum Laden')}`;
        return el('button', { class: cls, 'data-k': k, 'data-tip': tip, 'aria-label': tip, onclick: () => (st.files[k] ? selectStation(st.id, k) : chooseFiles(st, k)) }, k === 'K' ? 'S' : tr(k));
      })));
  }));
  const res = S.result;
  const t = res?.targets[0];
  put('#overall', t && Object.keys(t.shots).length
    ? [el('div', {}, tr('Ziel'), ': ', el('b', {}, t.name)), ...PRIMARIES.filter((k) => t.shots[k]).map((k) => el('div', { class: 'k' }, el('span', {}, tr(SHOT_NAMES[k])), el('b', {}, pct(t.shots[k].ratio - 1, 1, locale()))))]
    : el('div', {}, tr(stations().some((s) => Object.keys(s.files).length) ? 'Ziel- und Referenz-Panels markieren' : 'Noch keine Fotos')));
}
function editName(span, value, commit) {
  const inp = el('input', { type: 'text', value, class: 'side-label-edit', style: 'margin:0;height:22px', onkeydown: (e) => { if (e.key === 'Enter') inp.blur(); if (e.key === 'Escape') { inp.value = value; inp.blur(); } }, onblur: () => commit(inp.value) });
  span.replaceWith(inp);
  inp.focus(); inp.select();
}

// ---------- Bühne
function currentImage() { return S.images[station()?.id]?.[S.shot] || null; }
function renderStage() {
  const st = station();
  const img = currentImage();
  if (img) {
    if (!img.display || img.display.clip !== S.showClip) img.display = { canvas: renderImage(img, { showClip: S.showClip }), clip: S.showClip };
    view.setImage(img.display.canvas, img.width / img.height);
  } else {
    view.image = null;
    view.empty = tr(S.status[st?.id]?.[S.shot] === 'loading' ? 'RAW-Foto wird gelesen …' : 'RAW-Fotos laden oder hierher ziehen\n(je ein Foto für Rot, Grün und Blau)');
    view.draw();
  }
  // Wand immer zeigen, damit sich ihre Ecken greifen lassen
  view.regions = st?.regions || [];
  view.selected = S.regionId;
  view.inset = P().settings.inset;
  view.labels = {}; view.fills = {};
  view.dim = S.view === 'dev';
  $('#devLegend').classList.toggle('hidden', S.view !== 'dev' || !currentImage());
  $('#devLegendShot').textContent = tr(SHOT_NAMES[S.shot === 'K' ? 'W' : S.shot]);
  const res = S.result;
  const shot = S.shot === 'K' ? 'W' : S.shot;
  const bs = res?.byShot[shot];
  if (bs) {
    const c = CHANNEL[shot];
    for (const x of bs.regions) {
      if (x.station !== st.id) continue;
      const dev = c != null ? x.dev[c] : (x.dev[0] + x.dev[1] + x.dev[2]) / 3;
      if (S.view === 'dev') { view.fills[x.region] = devColor(dev, 0.06, 0.9); view.labels[x.region] = pct(dev, 1, locale()); }
      else if (x.role === 'target') view.labels[x.region] = pct(dev, 1, locale());
    }
  }
  view.draw();
}

// ---------- Anleitung unten
function coach(num, title, text, ok = false) {
  return [el('div', { class: `num ${ok ? 'ok' : ''}`, html: ok ? icon('check', 16) : '' }, ok ? null : String(num)), el('div', { class: 't' }, el('b', {}, title), el('span', {}, text))];
}
function renderGuide() {
  const st = station();
  const img = currentImage();
  let c = null;
  if (S.tool === 'target') c = coach('Z', 'Ziel-Panel aufziehen', 'Ein Rechteck über das Panel ziehen, das nicht passt. Ecken danach einzeln an die Fugen schieben.');
  else if (S.tool === 'ref') c = coach('N', 'Referenz-Panels aufziehen', 'Ein Rechteck je Nachbar-Panel. Am besten Nachbarn auf beiden Seiten, ähnlich weit von der Bildmitte.');
  else if (S.tool === 'wall') c = coach('W', 'Wand aufziehen', 'Ein Rechteck über alle Kabinette ziehen. Danach Ecken an die Außenkanten schieben und rechts das Raster einstellen.');
  else if (S.mode === 'mark' || S.mode === 'result') {
    if (!img && !Object.keys(st?.files || {}).length) c = coach(1, 'Fotos laden', 'RAW-Fotos (Rot, Grün, Blau) hierher ziehen oder rechts laden.');
    else if (!st?.regions.some((r) => r.role === 'target')) c = coach(2, 'Ziel markieren', 'Werkzeug „Ziel“ oben rechts wählen (Z) und das Panel aufziehen, das nicht passt. Oder mit „Wand“ (W) alle Kabinette auf einmal.');
    else if (!st?.regions.some((r) => r.role === 'ref')) c = coach(3, 'Referenzen markieren', 'Werkzeug „Referenz“ (N) und die Nachbar-Panels aufziehen, an die angeglichen werden soll.');
    else if (S.mode === 'mark' && S.result?.targets.length) c = coach(4, 'Ergebnis ansehen', 'Rechts unter „Ergebnis“ stehen die neuen Werte für VMP.', true);
  }
  put('#guide', c || []);
}

// ---------- Inspektor
function renderPanes() {
  put('#paneShoot', ...paneShoot());
  put('#paneMark', ...paneMark());
  put('#paneResult', ...paneResult());
  put('#paneCheck', ...paneCheck());
}

const CHECKS = [
  ['camera', 'RAW, manuell belichten', 'Modus M, ISO 100, Blende f/8, Weißabgleich fest. Kein JPEG, keine Bildprofile (S-Log, HLG), Objektivkorrekturen aus.'],
  ['aperture', 'Belichtungszeit 1/30 s oder länger', 'Ein Vielfaches der LED-Bildwiederholung, sonst entstehen Streifen. Mechanischer Verschluss statt elektronischem. Für alle Fotos dieselbe Zeit.'],
  ['target', 'Ziel-Panel in die Bildmitte', 'Frontal, auf Stativ, Nachbarn links und rechts ähnlich weit von der Mitte. Leicht unscharf stellen gegen Moiré.'],
  ['bulb', 'Raum abdunkeln, Wand warm laufen lassen', 'Etwa 30 Minuten vorher einschalten. Ein Foto mit schwarzem Testbild erfasst Restlicht und wird abgezogen.'],
  ['sliders', 'Nicht übersteuern', 'Im Histogramm muss rechts Luft bleiben, auch im hellsten Kanal. Die App warnt bei übersteuerten Pixeln.'],
];

function paneShoot() {
  const p = P();
  const ext = S.displays.filter((d) => !d.primary);
  const dsel = S.displays.find((d) => d.id === p.pattern.displayId) || ext[0];
  return [
    gtitle('Testbild auf der LED-Wand'),
    group(
      r('Bildschirm', select(S.displays.length ? S.displays.map((d) => [d.id, `${d.label} · ${d.pixelSize.width} × ${d.pixelSize.height}${d.primary ? ` (${tr('Hauptbildschirm')})` : ''}`]) : [['', tr('Kein Bildschirm')]], dsel?.id ?? '', (v) => { p.pattern.displayId = Number(v); markDirty(); if (S.patternOn) setPattern(S.patternColor); }, { 'aria-label': 'Bildschirm' }),
        { tip: 'Der Ausgang des Rechners, der zum LED-Controller (z. B. NovaStar KU20) geht. Das Testbild füllt ihn ganz aus.' }),
      r('Stufe', rangeCtl(p.pattern.level, 10, 100, 5, (v) => `${v} %`, null, (v) => { p.pattern.level = v; markDirty(); if (S.patternOn) setPattern(S.patternColor); }),
        { tip: '100 % ist volle Ansteuerung und hängt nicht vom Gamma ab. Weniger nur, wenn die Kamera selbst bei kurzer Zeit übersteuert.' }),
      el('div', { class: 'r wide' }, el('div', { class: 'pat-btns' }, ...SHOTS.map((k) => el('button', { 'data-k': k, class: S.patternOn && S.patternColor === k ? 'on' : '', 'data-tip': `${tr(SHOT_NAMES[k])} (${k})`, onclick: () => setPattern(k, !(S.patternOn && S.patternColor === k)) }, tr(SHOT_NAMES[k])))))),
    el('div', { class: 'hint' }, tr('Alternativ das Testbild im LED-Controller verwenden (VMP: Bildschirm testen). Beides läuft durch dieselbe Korrektur der Empfangskarten.')),
    gtitle('Kamera und Aufnahme'),
    el('div', { class: 'group' }, el('div', { class: 'checks' }, ...CHECKS.map(([i, t, s]) => el('div', {}, ic(i, 16), el('div', {}, el('b', {}, t), s))))),
    gtitle('Fotos'),
    group(el('div', { class: 'r wide' }, el('div', { style: 'display:flex;flex-direction:column;gap:8px;width:100%' },
      el('button', { class: 'btn primary large block', id: 'btnLoadRaw', onclick: () => chooseFiles() }, ic('image', 16), 'RAW-Fotos laden …'),
      el('span', { class: 'hint', style: 'padding:0' }, tr('Je Standort ein Foto pro Testbild: Rot, Grün, Blau, dazu optional Weiß und Schwarz. Steht die Farbe im Dateinamen (z. B. „…_rot.ARW“), wird sie erkannt, sonst der Reihe nach vergeben.'))))),
  ];
}

function slotRow(st, k) {
  const img = S.images[st.id]?.[k];
  const stt = S.status[st.id]?.[k];
  const f = st.files[k];
  let info = tr('Kein Foto'), cls = '', lvl = null;
  if (f && stt === 'loading') info = tr('wird gelesen …');
  else if (f && stt && stt !== 'ok') { info = stt; cls = 'bad'; }
  else if (img) {
    const e = img.exp || {};
    info = [fileName(f), e.iso ? `ISO ${e.iso}` : null, e.shutter ? shutterText(e.shutter, locale()) : null, e.aperture ? `f/${nf(e.aperture, 1).replace(/[,.]0$/, '')}` : null].filter(Boolean).join(' · ');
    const peak = img.peak ?? 0;
    lvl = peak;
    if (img.clip?.some((x) => x)) { cls = 'bad'; info = `${tr('Übersteuert')} · ${info}`; }
  }
  return el('div', { class: 'r wide' }, el('div', { class: 'slot' },
    el('span', { class: 'dot', 'data-k': k }, k === 'K' ? 'S' : tr(k)),
    el('div', { class: 'fn' }, el('b', {}, tr(SHOT_NAMES[k])), el('span', { class: cls, 'data-tip': f || '' }, info),
      lvl != null && k !== 'K' ? el('div', { class: `level ${lvl > 0.97 ? 'bad' : lvl < 0.1 ? 'warn' : ''}`, 'data-tip': `${tr('Hellster Wert')}: ${nf(lvl * 100, 0)} % ${tr('des Sensorbereichs')}` }, el('i', { style: `width:${Math.min(100, lvl * 100)}%` })) : null),
    el('div', { class: 'acts' },
      f ? iconBtn('image', 'Anzeigen', () => selectStation(st.id, k), { on: S.shot === k && station() === st }) : null,
      iconBtn('open', f ? 'Ersetzen …' : 'Laden …', () => chooseFiles(st, k)),
      f ? iconBtn('trash', 'Entfernen', () => removeShot(st, k)) : null)));
}

function regionRow(rg, devs) {
  const active = rg.id === S.regionId;
  return el('div', { class: `r ${active ? 'active' : ''}`, onclick: (e) => { if (!e.target.closest('button,input')) { S.regionId = rg.id; refresh(); } } },
    el('span', { class: `role-dot ${rg.role}` }),
    el('span', { class: 'nm', ondblclick: (e) => editName(e.target, rg.name, (v) => renameRegion(rg, v)) }, rg.name),
    el('span', { class: 'dv' }, devs[rg.id] != null ? pct(devs[rg.id], 1, locale()) : ''),
    rg.role === 'wall' ? el('span', { class: 'dv' }, `${rg.grid[0]} × ${rg.grid[1]}`) : seg([['target', 'Ziel', 'Das Panel, das angeglichen wird'], ['ref', 'Ref.', 'Referenz: daran wird angeglichen'], ['off', 'Aus', 'Nicht verwenden']], rg.role, (v) => setRole(rg, v), 'mini'));
}

function paneMark() {
  const st = station();
  if (!st) return [];
  const res = S.result;
  const bs = res?.byShot[S.shot === 'K' ? 'W' : S.shot];
  const devs = {};
  if (bs) for (const x of bs.regions) if (x.station === st.id) devs[x.region] = CHANNEL[S.shot] != null ? x.dev[CHANNEL[S.shot]] : null;
  const sel = region();
  const others = stations().filter((x) => x !== st && x.regions.length);
  const walls = st.regions.filter((x) => x.role === 'wall');
  const loose = st.regions.filter((x) => x.role !== 'wall' && !x.wall);
  return [
    gtitle(st.name),
    group(...SHOTS.map((k) => slotRow(st, k))),
    gtitle('Panels', iconBtn('target', 'Ziel aufziehen (Z)', () => setTool('target')), iconBtn('square', 'Referenz aufziehen (N)', () => setTool('ref')), iconBtn('grid', 'Wand aufziehen (W)', () => setTool('wall'))),
    st.regions.length ? null : el('div', { class: 'group' }, el('div', { class: 'empty-note' }, tr('Noch keine Panels. Oben rechts im Foto ein Werkzeug wählen und aufziehen.'))),
    loose.length ? el('div', { class: 'group rlist' }, ...loose.map((x) => regionRow(x, devs))) : null,
    ...walls.map((w) => [
      el('div', { class: 'group rlist', style: 'margin-top:6px' }, regionRow(w, devs),
        el('div', { class: 'r' }, el('span'), el('span', { class: 'nm muted', 'data-tip': 'Spalten × Zeilen' }, tr('Raster')),
          el('span', { class: 'pair', style: 'width:120px' },
            el('input', { type: 'number', min: 1, max: 40, value: w.grid[0], 'aria-label': 'Spalten', onchange: (e) => setGrid(w, Number(e.target.value), w.grid[1]) }),
            el('span', {}, '×'),
            el('input', { type: 'number', min: 1, max: 20, value: w.grid[1], 'aria-label': 'Zeilen', onchange: (e) => setGrid(w, w.grid[0], Number(e.target.value)) })), el('span')),
        ...st.regions.filter((x) => x.wall === w.id).map((x) => regionRow(x, devs))),
    ]),
    sel ? el('div', { class: 'act' }, el('span', { class: 'hint' }, tr(sel.role === 'wall' ? 'Ecken der Wand an die Außenkanten schieben, das Raster folgt perspektivisch.' : 'Ecken im Foto an die Fugen schieben. Entf löscht.')), el('button', { class: 'link danger', onclick: () => deleteRegion(sel) }, tr('Löschen'))) : null,
    others.length && !st.regions.length ? el('div', { class: 'act' }, el('span', { class: 'hint' }, tr('Gleicher Bildausschnitt wie ein anderer Standort?')), select([['', tr('Panels übernehmen von …')], ...others.map((o) => [o.id, o.name])], '', (v) => copyRegionsFrom(stations().find((x) => x.id === v)))) : null,
    gtitle('Messfläche'),
    group(r('Rand weglassen', rangeCtl(Math.round(P().settings.inset * 100), 0, 40, 1, (v) => `${v} %`, null, (v) => { pushUndo(); P().settings.inset = v / 100; markDirty(); scheduleEval(); refresh(); }),
      { tip: 'Gemessen wird nur das Innere jedes Panels. Der Rand mit Fugen und Kanten der Nachbarn bleibt außen vor. Die gestrichelte Linie im Foto zeigt die Messfläche.' })),
  ];
}

function gainTable(t) {
  const max = unitMax();
  const rows = [...PRIMARIES, 'W'].filter((k) => t.shots[k]);
  return el('table', { class: 'gtable' },
    el('thead', {}, el('tr', {}, el('th', {}, ''), el('th', {}, 'Abweichung'), el('th', {}, 'Jetzt'), el('th', {}, 'Neu'))),
    el('tbody', {}, ...rows.map((k) => {
      const sh = t.shots[k], g = t.gains[k];
      const dev = sh.ratio - 1;
      return el('tr', {},
        el('td', {}, el('span', { class: 'k' }, el('i', { 'data-k': k }), tr(SHOT_NAMES[k]))),
        el('td', { class: `dev ${dev > 0.005 ? 'pos' : dev < -0.005 ? 'neg' : ''}` }, pct(dev, 1, locale())),
        el('td', {}, g ? el('input', { type: 'number', step: P().settings.unit === 'steps' ? 1 : 0.1, min: 0, max, value: roundGain(g.current), 'aria-label': `${tr(SHOT_NAMES[k])} ${tr('jetzt')}`, id: `cur-${t.name}-${k}`,
          onchange: (e) => { pushUndo(); (P().current[t.name] ||= {})[k] = Math.max(0, Math.min(max, Number(e.target.value) || 0)); markDirty(); scheduleEval(); } }) : '–'),
        el('td', { class: `big ${g?.keep ? 'muted' : ''}`, 'data-tip': g?.clamped ? 'Höher geht nicht: dieses Panel bleibt, die anderen werden abgesenkt (siehe unten).' : g?.keep ? 'Abweichung unter 0,5 %: so lassen.' : null }, g ? `${nf(roundGain(g.value), P().settings.unit === 'steps' ? 0 : 1)}${unitText()}${g.clamped ? ' *' : ''}` : el('span', { class: 'muted' }, tr('nur Kontrolle'))));
    })));
}

function targetCard(t, res) {
  const notes = [];
  const clamped = Object.entries(t.gains).filter(([, g]) => g.clamped);
  if (clamped.length) notes.push(note(`* ${tr('Das Panel ist in')} ${clamped.map(([k]) => tr(SHOT_NAMES[k])).join(', ')} ${tr('zu dunkel und kann nicht heller werden. Stattdessen alle anderen Panels in diesem Kanal um')} ${nf((1 - t.others) * 100, 1)} % ${tr('absenken (in VMP für den ganzen Bildschirm, oder für die direkten Nachbarn, wenn der Übergang dort sonst sichtbar wird).')}`));
  for (const w of res.warnings.filter((x) => x.kind === 'hue' && x.target === t.name)) notes.push(note(w.text));
  const okAll = PRIMARIES.every((k) => !t.shots[k] || Math.abs(t.shots[k].ratio - 1) < 0.01);
  if (okAll && PRIMARIES.some((k) => t.shots[k])) notes.push(note('Alle Grundfarben liegen innerhalb von 1 %. Das ist mit dem Auge kaum noch zu sehen.', 'ok'));
  if (t.shots.W) notes.push(note(`${tr('Weiß-Foto')}: ${['R', 'G', 'B'].map((k, i) => `${tr(k)} ${pct(t.shots.W.ratioVec[i] - 1, 1, locale())}`).join(' · ')}. ${tr('Nach der Korrektur sollten alle drei nahe 0 liegen.')}`, 'info'));
  return el('div', { class: 'res-card' },
    el('h3', {}, el('span', { class: 'role-dot target' }), t.name),
    el('div', { class: 'sub' }, `${tr('verglichen mit')} ${res.byShot[Object.keys(t.shots)[0]]?.refN || 0} ${tr('Referenz-Messungen')}`),
    gainTable(t), ...notes);
}

function paneResult() {
  const p = P();
  const res = S.result;
  const s = p.settings;
  const settingsGroup = [
    gtitle('Einstellungen'),
    group(
      r('Vignettierung', select([['auto', tr('Aus den Referenzen schätzen')], ['flat', tr('Flat-Field-Aufnahme')], ['off', tr('Nicht ausgleichen')]], s.vignette, (v) => { pushUndo(); s.vignette = v; markDirty(); scheduleEval(); if (v === 'flat' && !p.flat) chooseFlat(); }),
        { tip: 'Objektive werden zum Rand dunkler, LEDs strahlen schräg schwächer ab. „Schätzen“ passt einen Abfall zur Bildmitte an die Referenz-Panels an (ab 6 Panels in unterschiedlichem Abstand zur Mitte, z. B. mit „Wand“). Genauer ist eine Flat-Field-Aufnahme: gleiches Objektiv, gleiche Blende und Brennweite, eine gleichmäßig helle Fläche formatfüllend, z. B. Weiß durch ein Opalglas oder Diffusor direkt vor dem Objektiv.' }),
      s.vignette === 'flat' ? r('Flat-Field', el('button', { class: 'btn', onclick: chooseFlat }, p.flat ? fileName(p.flat) : tr('Wählen …')), { sub: S.flat?.path === p.flat && S.flat ? `${tr('Mitte')} ${nf(S.flat.img.peak * 100, 0)} % ${tr('ausgesteuert')}` : null }) : null,
      r('Einheit in VMP', seg([['percent', 'Prozent'], ['steps', '0–255']], s.unit, (v) => { pushUndo(); s.unit = v; P().current = {}; markDirty(); scheduleEval(); }),
        { tip: 'Wie VMP die Werte für Rot, Grün und Blau anzeigt. Die eingestellten Werte („Jetzt“) bitte aus VMP übernehmen. Standard ist 100 % bzw. 255.' })),
  ];
  if (!res || !res.measuredCount) {
    return [el('div', { class: 'status' }, el('div', { class: 'head' }, el('div', { class: 'ic-wrap', html: icon('image', 16) }), el('div', {}, el('b', {}, tr('Noch kein Ergebnis')), el('span', {}, tr('Fotos laden und mindestens ein Ziel- und ein Referenz-Panel markieren.'))))), ...settingsGroup];
  }
  const vig = res.vignette;
  const vigText = vig.mode === 'auto' ? `${tr('Geschätzt: zum Bildrand')} ${pct(vig.edge - 1, 0, locale())}` : vig.mode === 'flat' ? tr('Mit Flat-Field ausgeglichen') : vig.reason === 'few' || vig.reason === 'spread' ? tr('Zu wenige Referenzen in unterschiedlichem Abstand zur Bildmitte, nicht ausgeglichen') : tr('Nicht ausgeglichen');
  const warnings = res.warnings.filter((w) => w.kind !== 'hue');
  return [
    ...(res.targets.length ? res.targets.map((t) => targetCard(t, res)) : [el('div', { class: 'status warn' }, el('div', { class: 'head' }, el('div', { class: 'ic-wrap', html: icon('target', 16) }), el('div', {}, el('b', {}, tr('Kein Ziel-Panel')), el('span', {}, tr('Unter „Markieren“ ein Panel als Ziel festlegen.')))))]),
    res.outliers.length ? [gtitle('Auffällige Referenzen'), el('div', { class: 'group rlist' }, ...res.outliers.slice(0, 5).map((o) => el('div', { class: 'r' }, el('span', { class: 'role-dot' }), el('span', { class: 'nm' }, o.name), el('span', { class: 'dv' }, `${tr(SHOT_NAMES[o.shot])} ${pct(o.dev, 1, locale())}`), el('button', { class: 'btn', onclick: () => setRoleByName(o.name, 'target') }, tr('Als Ziel'))))),
      el('div', { class: 'hint' }, tr('Diese Panels weichen um mehr als 3 % vom Rest ab. Als Ziel setzen oder auf „Aus“ stellen, damit sie die Referenz nicht verfälschen.'))] : null,
    warnings.length ? [gtitle('Hinweise'), el('div', { class: 'res-card' }, ...warnings.map((w) => note(`${tr(w.text)}${w.files ? ` (${w.files.join(', ')})` : ''}${w.regions ? ` (${w.regions.join(', ')})` : ''}`)))] : null,
    gtitle('Messung'),
    group(
      r('Vignettierung', el('span', { class: 'muted' }, vigText)),
      ...PRIMARIES.filter((k) => res.byShot[k]).map((k) => r(tr(SHOT_NAMES[k]), el('span', { class: 'muted' }, `${res.byShot[k].refN} ${tr('Ref.')} · ${tr('Streuung')} ${res.byShot[k].spread != null ? `${nf(res.byShot[k].spread * 100, 1)} %` : '–'} · ${tr('Pegel')} ${nf(res.byShot[k].ref[CHANNEL[k]] * 100, 0)} %`),
        { tip: 'Streuung: wie stark sich die Referenz-Panels untereinander unterscheiden. Pegel: Helligkeit der Referenzen in Prozent des Sensorbereichs.' }))),
    el('div', { class: 'copy-row' },
      el('button', { class: 'btn', id: 'btnCopy', onclick: copyValues, disabled: !res.targets.length }, ic('copy', 14), 'Werte kopieren'),
      el('button', { class: 'btn', id: 'btnReport', onclick: exportReport }, ic('export', 14), 'Bericht …')),
    ...settingsGroup,
  ];
}

function paneCheck() {
  const p = P();
  const res = S.result;
  const hist = S.results.map((x, i) => ({ x, i })).filter(({ x }) => x?.targets.length);
  return [
    gtitle('In VMP eintragen'),
    el('div', { class: 'res-card vmp' },
      el('div', {}, tr('NovaStar VMP, für jedes Ziel-Panel:')),
      el('ol', {},
        el('li', {}, tr('Bildschirm verbinden, unter '), el('b', {}, tr('Correction → Modules')), tr(' das Kabinett (bzw. Modul) des Ziel-Panels wählen.')),
        el('li', {}, tr('Für Rot, Grün und Blau die Werte aus der Spalte „Neu“ eintragen. Nur absenken, nicht über den bisherigen Wert.')),
        el('li', {}, tr('Ist ein Wert mit * markiert, stattdessen die übrigen Panels in diesem Kanal absenken (siehe Ergebnis).')),
        el('li', {}, tr('Speichern bzw. an die Empfangskarte senden, dann Kontrollfotos machen.'))),
      res?.targets.length ? el('table', { class: 'gtable' }, el('tbody', {}, ...res.targets.flatMap((t) => PRIMARIES.filter((k) => t.gains[k]).map((k) => el('tr', {}, el('td', {}, `${t.name} · ${tr(SHOT_NAMES[k])}`), el('td', { class: 'big' }, `${nf(roundGain(t.gains[k].value), P().settings.unit === 'steps' ? 0 : 1)}${unitText()}${t.gains[k].clamped ? ' *' : ''}`)))))) : note('Noch kein Ergebnis.', 'info')),
    el('div', { class: 'act' }, el('span', { class: 'hint' }, tr('Eingetragen? Dann mit denselben Kameraeinstellungen und Standorten noch einmal fotografieren.')),
      el('button', { class: 'btn primary', id: 'btnNextRound', onclick: applyAndCheck, disabled: !res?.targets.length }, ic('repeat', 14), 'Kontrollmessung')),
    hist.length > 1 || p.round > 0 ? [gtitle('Verlauf'), el('div', { class: 'res-card' }, el('table', { class: 'gtable' },
      el('thead', {}, el('tr', {}, el('th', {}, ''), ...PRIMARIES.map((k) => el('th', {}, tr(SHOT_NAMES[k]))))),
      el('tbody', {}, ...S.results.map((x, i) => x?.targets[0] ? el('tr', {}, el('td', {}, i === 0 ? tr('Messung') : `${tr('Kontrolle')} ${i}`), ...PRIMARIES.map((k) => el('td', { class: `dev ${Math.abs((x.targets[0].shots[k]?.ratio ?? 1) - 1) < 0.01 ? '' : 'pos'}` }, x.targets[0].shots[k] ? pct(x.targets[0].shots[k].ratio - 1, 1, locale()) : '–'))) : null))),
      note('Ziel: alle Abweichungen unter etwa 1 %. Ist es nach zwei Runden nicht besser, liegt es eher am Farbort (andere LED-Charge) als an der Helligkeit.', 'info'))] : null,
    gtitle('Grenzen'),
    el('div', { class: 'res-card vmp' }, el('div', {}, tr('Die Kamera misst relativ: Panel gegen Nachbarn, je Grundfarbe. Das gleicht Helligkeit und Weißpunkt an, solange die LEDs dieselbe Wellenlänge haben. Den absoluten Farbort (z. B. eine grüne LED, die um ein paar Nanometer verschoben ist) sieht eine Kamera anders als das Auge. Dafür braucht es ein Colorimeter. Flecken innerhalb eines Panels lassen sich so nicht korrigieren, nur ganze Kabinette oder Module.'))),
  ];
}

// ------------------------------------------------------------------ Ausgabe der Werte
function valuesText() {
  const res = S.result;
  if (!res) return '';
  const lines = [`${tr('LED Wall Kalibrator')} · ${P().name} · ${P().round === 0 ? tr('Messung') : `${tr('Kontrolle')} ${P().round}`} · ${new Date().toLocaleString(locale())}`];
  for (const t of res.targets) {
    lines.push('', t.name);
    for (const k of PRIMARIES) {
      const sh = t.shots[k], g = t.gains[k];
      if (!sh) continue;
      lines.push(`  ${tr(SHOT_NAMES[k]).padEnd(6)} ${pct(sh.ratio - 1, 1, locale()).padStart(9)}   ${tr('jetzt')} ${nf(roundGain(g.current), 1)}${unitText()} → ${tr('neu')} ${nf(roundGain(g.value), P().settings.unit === 'steps' ? 0 : 1)}${unitText()}${g.clamped ? ` (${tr('Rest absenken um')} ${nf((1 - g.others) * 100, 1)} %)` : ''}`);
    }
  }
  return lines.join('\n');
}
async function copyValues() {
  await api.copyText(valuesText());
  toast('Werte kopiert');
}
async function exportReport() {
  const res = S.result;
  if (!res) return;
  const file = await api.saveDialog({ title: tr('Bericht speichern'), defaultPath: `${P().name.replace(/[\\/:*?"<>|]/g, '_')}-Bericht.csv`, filters: [{ name: 'CSV', extensions: ['csv'] }, { name: tr('Text'), extensions: ['txt'] }] });
  if (!file) return;
  if (/\.txt$/i.test(file)) await api.writeFile(file, valuesText());
  else {
    const sep = ';';
    const rows = [['Runde', 'Standort', 'Panel', 'Rolle', 'Aufnahme', 'R', 'G', 'B', 'Abweichung', 'Streuung', 'Abstand Mitte', 'Übersteuert'].map(tr)];
    for (const [k, bs] of Object.entries(res.byShot)) {
      for (const x of bs.regions) {
        const st = P().stations.find((s) => s.id === x.station);
        const c = CHANNEL[k];
        rows.push([P().round, st?.name, x.name, tr(ROLE_NAMES[x.role] || x.role), tr(SHOT_NAMES[k]), ...x.stats.mean.map((v) => v.toFixed(5)), c != null ? (x.dev[c] * 100).toFixed(2) : '', (x.stats.std[c ?? 1] * 100).toFixed(2), x.stats.radius.toFixed(3), (x.stats.clip * 100).toFixed(2)]);
      }
    }
    for (const t of res.targets) for (const [k, g] of Object.entries(t.gains)) rows.push([P().round, '', t.name, tr('Neu'), tr(SHOT_NAMES[k]), '', '', '', ((t.shots[k].ratio - 1) * 100).toFixed(2), '', '', '', `${roundGain(g.current)} -> ${roundGain(g.value)}`]);
    const csv = rows.map((rw) => rw.map((v) => (/[;"\n]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? '').replace('.', locale() === 'de-DE' && /^-?\d+\.\d+$/.test(String(v)) ? ',' : '.'))).join(sep)).join('\r\n');
    await api.writeFile(file, '﻿' + csv);
  }
  toast('Bericht gespeichert');
  api.showItem(file);
}

// ------------------------------------------------------------------ Datei / Projekt
function serialize() { return JSON.stringify(P(), null, 1); }
async function save(as = false) {
  let path = S.projectPath;
  if (!path || as) {
    path = await api.saveDialog({ title: tr('Messung speichern'), defaultPath: 'LED-Wand.ledcal.json', filters: [{ name: tr('Messung'), extensions: ['json'] }] });
    if (!path) return;
  }
  P().name = fileName(path).replace(/\.ledcal\.json$|\.json$/, '');
  await api.writeFile(path, serialize());
  S.projectPath = path;
  S.dirty = false;
  refresh();
  toast('Gespeichert');
}
async function openProject(path) {
  if (!path) {
    const files = await api.openDialog({ title: tr('Messung öffnen'), filters: [{ name: tr('Messung'), extensions: ['json'] }], properties: ['openFile'] });
    if (!files?.[0]) return;
    path = files[0];
  }
  try {
    await applyProject(JSON.parse(await api.readFile(path, 'utf8')));
    S.projectPath = path;
    S.dirty = false;
    refresh();
    toast('Messung geöffnet');
  } catch (err) { toast(`Konnte nicht geöffnet werden: ${err.message}`); }
}
async function applyProject(data) {
  S.project = migrateProject(data);
  S.images = {}; S.status = {}; S.flat = null; S.result = null; S.results = [];
  S.stationId = stations()[0]?.id;
  S.regionId = null;
  undoStack.length = redoStack.length = 0;
  ensureImages();
  scheduleEval();
  refresh();
}
let autosaveTimer;
async function writeAutosave() {
  const { userData } = await api.paths();
  await api.writeFile(`${userData}/autosave.ledcal.json`, serialize());
}
function markDirty() {
  S.dirty = true;
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(writeAutosave, 1200);
}
window.flushAutosave = async () => { if (!S.dirty) return; clearTimeout(autosaveTimer); await writeAutosave(); };

/** Demo: künstliche Wand mit 6 × 2 Kabinetten, eines ist im Rot zu hell und im Blau zu dunkel. */
async function loadDemo() {
  const p = newProject();
  p.name = 'Demo';
  const st = p.stations[0];
  st.name = 'Demo-Wand';
  for (const k of SHOTS) st.files[k] = `demo:${k}`;
  const wall = addRegion(p, st, DEMO.wall.map((q) => [...q]), 'wall', 'Wand');
  wall.grid = [DEMO.cols, DEMO.rows];
  splitWall(p, st, wall, splitQuad);
  st.regions.find((x) => x.cell?.[0] === DEMO.target.col && x.cell?.[1] === DEMO.target.row).role = 'target';
  await applyProject(p);
  S.shot = 'R';
  markDirty();
}
const isDemo = () => P().stations.some((s) => Object.values(s.files).some((f) => f.startsWith('demo:')));

// ------------------------------------------------------------------ Kleinkram
let toastTimer;
function toast(text) {
  const t = $('#toast');
  t.textContent = tr(text);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3600);
}

// ------------------------------------------------------------------ Einführung
const ACC = 'var(--accent)';
const ART = {
  welcome: `<svg width="220" height="110" viewBox="0 0 220 110" fill="none" stroke-linecap="round" stroke-linejoin="round">
    ${[0, 1, 2, 3, 4].map((i) => `<rect x="${14 + i * 39}" y="14" width="36" height="58" rx="2" fill="currentColor" opacity="${i === 2 ? 0 : 0.14}" stroke="currentColor" stroke-opacity=".35"/>`).join('')}
    <rect x="92" y="14" width="36" height="58" rx="2" fill="#ff9f0a" opacity=".35" stroke="#ff9f0a" stroke-width="1.6"/>
    <rect x="86" y="84" width="48" height="22" rx="5" fill="${ACC}"/><circle cx="110" cy="95" r="7" fill="none" stroke="#fff" stroke-width="2"/>
    <path d="M110 84 L110 74" stroke="${ACC}" stroke-width="1.4" stroke-dasharray="2 3"/>
  </svg>`,
};
let obPage = 0, obShown = -1;
const OB_PAGES = 3;
function onboardingSeen() { try { return localStorage.getItem('ledcal.onboarded') === '1'; } catch { return false; } }
function showOnboarding(page = 0) { obPage = page; $('#onboarding').replaceChildren(); $('#onboarding').classList.remove('hidden'); renderOnboarding(); }
function closeOnboarding() {
  $('#onboarding').classList.add('hidden');
  try { localStorage.setItem('ledcal.onboarded', '1'); } catch { /* egal */ }
}
function feat(iconName, title, text) { return el('div', { class: 'feat' }, el('div', { class: 'fi', html: icon(iconName, 20) }), el('b', {}, title), el('span', {}, text)); }
function renderOnboarding() {
  const pages = [
    () => [
      el('div', { class: 'hero', html: ART.welcome }),
      el('h1', { id: 'obTitle' }, 'Willkommen'),
      el('p', { class: 'lead' }, 'LED Wall Kalibrator gleicht ein einzelnes Panel einer LED-Wand an seine Nachbarn an. Gemessen wird mit RAW-Fotos einer normalen Kamera, das Ergebnis sind neue Werte für Rot, Grün und Blau zum Eintragen in die Software des LED-Controllers.'),
      el('div', { class: 'feats' },
        feat('camera', 'Aufnehmen', 'Testbild in Rot, Grün und Blau auf die Wand, je ein RAW-Foto mit fester Belichtung.'),
        feat('target', 'Markieren', 'Das Panel, das nicht passt, und seine Nachbarn im Foto aufziehen.'),
        feat('sliders', 'Ergebnis', 'Abweichung je Grundfarbe und die neuen Werte für VMP.'),
        feat('repeat', 'Kontrolle', 'Werte eintragen, noch einmal fotografieren, Rest prüfen.')),
    ],
    () => [
      el('h1', { id: 'obTitle' }, 'So entsteht ein gutes Foto'),
      el('p', { class: 'lead' }, 'Die Kamera dient als Messgerät. Dafür muss jedes Foto gleich belichtet und unbearbeitet sein.'),
      el('div', { class: 'group', style: 'max-width:500px' }, el('div', { class: 'checks' }, ...CHECKS.slice(0, 4).map(([i, t, s]) => el('div', {}, ic(i, 16), el('div', {}, el('b', {}, t), s))))),
    ],
    () => [
      el('h1', { id: 'obTitle' }, 'Womit möchtest du starten?'),
      el('p', { class: 'lead' }, 'Die Demo ist eine künstliche Wand aus 6 × 2 Kabinetten. Eines ist im Rot 6 % zu hell und im Blau 3 % zu dunkel.'),
      el('div', { class: 'choices' },
        el('button', { class: `choice ${isDemo() ? 'on' : ''}`, id: 'obDemo', onclick: async () => { await loadDemo(); renderOnboarding(); } },
          el('div', { class: 'ci', html: icon('wall', 26) }), el('b', {}, 'Mit der Demo'), el('span', {}, 'Wand mit 12 Kabinetten')),
        el('button', { class: `choice ${!isDemo() && stations().some((s) => Object.keys(s.files).length) ? 'on' : ''}`, id: 'obOwn', onclick: async () => { if (isDemo()) await applyProject(newProject()); closeOnboarding(); setMode('shoot'); } },
          el('div', { class: 'ci', html: icon('camera', 26) }), el('b', {}, 'Eigene Messung'), el('span', {}, 'Mit „Aufnehmen“ beginnen'))),
    ],
  ];
  const last = obPage === OB_PAGES - 1;
  const root = $('#onboarding');
  let sheet = root.querySelector(':scope > .sheet');
  if (!sheet) {
    sheet = el('div', { class: 'sheet' },
      el('button', { class: 'sheet-close', id: 'obClose', type: 'button', 'aria-label': 'Einführung schließen', 'data-tip': 'Schließen (Esc)', onclick: () => closeOnboarding(), html: icon('close', 14) }),
      el('div', { class: 'body' }),
      el('div', { class: 'foot' }, el('div', { class: 'dots' }, ...Array.from({ length: OB_PAGES }, () => el('i')))));
    root.replaceChildren(sheet);
    obShown = -1;
  }
  const body = el('div', { class: 'body' }, ...pages[obPage]());
  if (obShown >= 0 && obShown !== obPage) body.classList.add('ob-swap');
  sheet.querySelector('.body').replaceWith(body);
  obShown = obPage;
  const foot = sheet.querySelector('.foot');
  foot.querySelectorAll('.dots i').forEach((d, i) => d.classList.toggle('on', i === obPage));
  foot.replaceChildren(...[foot.querySelector('.dots'),
    obPage > 0 ? el('button', { class: 'btn', onclick: () => { obPage--; renderOnboarding(); } }, 'Zurück') : null,
    el('button', { class: 'btn primary', id: 'obNext', onclick: () => { if (last) { closeOnboarding(); setMode(isDemo() ? 'result' : 'shoot'); } else { obPage++; renderOnboarding(); } } }, last ? (isDemo() ? 'Ergebnis der Demo ansehen' : 'Los geht’s') : 'Weiter')].filter(Boolean));
  $('#obNext').focus();
}

// ------------------------------------------------------------------ Hilfe-Menü
function toggleHelp() {
  const m = $('#helpMenu');
  if (!m.classList.contains('hidden')) return m.classList.add('hidden');
  const mod = api.platform === 'darwin' ? '⌘' : 'Strg';
  const keys = [[['Z'], 'Ziel aufziehen'], [['N'], 'Referenz aufziehen'], [['W'], 'Wand aufziehen'], [['V'], 'Auswählen'], [['1', '–', '5'], 'Rot, Grün, Blau, Weiß, Schwarz zeigen'], [['Entf'], 'Panel löschen'], [['0'], 'Ganzes Foto'], [['Alt'], 'mit Ziehen: verschieben'], [[mod, 'Z'], 'Rückgängig']];
  m.replaceChildren(
    el('button', { role: 'menuitem', onclick: () => { m.classList.add('hidden'); showOnboarding(0); } }, ic('book'), 'Einführung anzeigen'),
    el('button', { role: 'menuitem', onclick: async () => { m.classList.add('hidden'); await loadDemo(); setMode('result'); } }, ic('wall'), 'Demo laden'),
    el('hr'),
    el('div', { class: 'ttl' }, 'Sprache'),
    el('div', { class: 'seg lang' }, ...LANGS.map(([id, name]) => el('button', { class: getLang() === id ? 'on' : '', onclick: () => api.setLang(id) }, name))),
    el('hr'),
    el('div', { class: 'ttl' }, 'Tastenkürzel'),
    el('div', { class: 'keys' }, ...keys.flatMap(([k, t]) => [el('span', { class: 'k' }, ...k.map((x) => (x === '–' ? el('span', {}, '–') : el('kbd', {}, x)))), el('span', {}, t)])));
  m.classList.remove('hidden');
  const b = $('#btnHelp').getBoundingClientRect();
  m.style.top = `${b.bottom + 6}px`;
  m.style.left = `${Math.min(b.left, innerWidth - m.offsetWidth - 8)}px`;
}
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#helpMenu, #btnHelp')) $('#helpMenu').classList.add('hidden'); });

// ------------------------------------------------------------------ Verdrahtung
$('#btnOpen').onclick = () => openProject();
$('#btnSave').onclick = () => save();
$('#btnUndo').onclick = undo;
$('#btnRedo').onclick = redo;
$('#btnHelp').onclick = toggleHelp;
$('#btnAddStation').onclick = addStation;
$('#btnPattern').onclick = () => setPattern(S.patternColor, !S.patternOn);
$('#toolSelect').onclick = () => setTool('select');
$('#toolTarget').onclick = () => setTool('target');
$('#toolRef').onclick = () => setTool('ref');
$('#toolWall').onclick = () => setTool('wall');
$('#btnFit').onclick = () => view.fit();
$('#tglClip').onclick = () => { S.showClip = !S.showClip; $('#tglClip').classList.toggle('on', S.showClip); $('#tglClip').setAttribute('aria-pressed', String(S.showClip)); refresh(); };
document.querySelectorAll('#modes button').forEach((b) => { b.onclick = () => setMode(b.dataset.mode); });
document.querySelectorAll('#viewMode button').forEach((b) => {
  b.onclick = () => { S.view = b.dataset.view; document.querySelectorAll('#viewMode button').forEach((x) => x.classList.toggle('on', x === b)); refresh(true); };
});
$('#view').addEventListener('contextmenu', (e) => e.preventDefault());

// Dateien ins Fenster ziehen
let dragDepth = 0;
window.addEventListener('dragenter', (e) => { if (e.dataTransfer?.types?.includes('Files')) { dragDepth++; $('#dropHint').classList.remove('hidden'); } });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#dropHint').classList.add('hidden'); } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  $('#dropHint').classList.add('hidden');
  const paths = [...(e.dataTransfer?.files || [])].map((f) => (window.api?.pathForFile ? window.api.pathForFile(f) : f.path)).filter(Boolean);
  if (paths.length) assignFiles(station(), paths);
});

window.addEventListener('keydown', (e) => {
  if (!$('#onboarding').classList.contains('hidden')) { if (e.key === 'Escape') closeOnboarding(); return; }
  const ae = document.activeElement, tag = ae?.tagName;
  if ((tag === 'INPUT' && ae.type !== 'checkbox' && ae.type !== 'range') || tag === 'SELECT' || tag === 'TEXTAREA') return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); return e.shiftKey ? redo() : undo(); }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); return redo(); }
  if (mod) return;
  if (e.key === ' ') { view.spaceDown = true; return; }
  const k = e.key.toLowerCase();
  if (k === 'escape') { if (S.tool !== 'select') setTool('select'); else { S.regionId = null; refresh(); } return; }
  if (k === 'v') return setTool('select');
  if (k === 'z') return setTool('target');
  if (k === 'n') return setTool('ref');
  if (k === 'w') return setTool('wall');
  if (k === '0') return view.fit();
  if ((k === 'delete' || k === 'backspace') && region()) { e.preventDefault(); return deleteRegion(); }
  if (/^[1-5]$/.test(k)) { S.shot = SHOTS[Number(k) - 1]; return refresh(); }
});
window.addEventListener('keyup', (e) => { if (e.key === ' ') view.spaceDown = false; });

// Tooltips: erscheinen nach kurzer Verzögerung
(function tooltips() {
  const tip = $('#tooltip');
  let timer, cur;
  document.addEventListener('pointerover', (e) => {
    const t = e.target.closest('[data-tip]');
    if (t === cur) return;
    cur = t;
    clearTimeout(timer);
    tip.classList.remove('show');
    if (!t || !t.dataset.tip) return;
    timer = setTimeout(() => {
      tip.textContent = t.dataset.tip;
      const rc = t.getBoundingClientRect();
      tip.style.left = '0px'; tip.style.top = '0px';
      const w = tip.offsetWidth, h = tip.offsetHeight;
      const x = Math.min(Math.max(8, rc.left + rc.width / 2 - w / 2), innerWidth - w - 8);
      let y = rc.bottom + 8;
      if (y + h > innerHeight - 8) y = rc.top - h - 8;
      tip.style.left = `${x}px`; tip.style.top = `${y}px`;
      tip.classList.add('show');
    }, t.classList.contains('info') ? 150 : 600);
  });
  document.addEventListener('pointerdown', () => { clearTimeout(timer); tip.classList.remove('show'); });
})();
document.body.classList.add(`platform-${api.platform}`);
hydrateIcons();

api.onMenu((cmd) => {
  if (cmd.startsWith('pattern:')) return setPattern(cmd.slice(8), true);
  ({
    new: () => applyProject(newProject()).then(() => { S.projectPath = null; setMode('shoot'); }),
    open: () => openProject(),
    save: () => save(),
    saveAs: () => save(true),
    loadRaw: () => chooseFiles(),
    report: exportReport,
    undo, redo,
    onboarding: () => showOnboarding(0),
  })[cmd]?.();
});
api.onPatternClosed(() => { S.patternOn = false; $('#btnPattern').classList.remove('on'); $('#btnPattern').setAttribute('aria-pressed', 'false'); refresh(); });
api.onPatternKey((k) => (k === 'Escape' ? setPattern(S.patternColor, false) : setPattern(k, true)));
api.onDisplaysChanged(async () => { S.displays = await api.listDisplays(); refresh(); });

function applyLang(l) {
  setLang(l);
  document.documentElement.lang = getLang();
  translateDom(document.body);
  if (!$('#helpMenu').classList.contains('hidden')) { $('#helpMenu').classList.add('hidden'); toggleHelp(); }
  if (!$('#onboarding').classList.contains('hidden')) renderOnboarding();
  for (const st of Object.values(S.status)) for (const k of Object.keys(st)) if (st[k] !== 'ok' && st[k] !== 'loading') delete st[k];
  refresh();
}
api.onLangChanged((l) => applyLang(l));
api.onUpdateStatus((text) => toast(text));

// Start: letzte Sitzung wiederherstellen
(async function start() {
  setLang(await api.getLang());
  document.documentElement.lang = getLang();
  translateDom(document.body);
  let mode = 'shoot';
  try { mode = localStorage.getItem('ledcal.mode') || mode; } catch { /* egal */ }
  S.displays = await api.listDisplays();
  const { userData } = await api.paths();
  const auto = `${userData}/autosave.ledcal.json`;
  if (await api.exists(auto)) {
    try {
      await applyProject(JSON.parse(await api.readFile(auto, 'utf8')));
      if (stations().some((s) => Object.keys(s.files).length)) toast('Letzte Sitzung wiederhergestellt');
    } catch { /* ignorieren */ }
  }
  S.stationId ||= stations()[0]?.id;
  setMode(mode);
  setTool('select');
  if (!onboardingSeen()) showOnboarding(0);
  window.__app = { S, refresh, setMode, setTool, assignFiles, loadDemo, applyProject, evaluateNow: runEval, onCreate, setRole, setGrid, startRoundNow: applyAndCheck, view, showOnboarding, closeOnboarding, guessShot, ready: true };
})();
