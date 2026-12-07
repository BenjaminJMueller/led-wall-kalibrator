// Projektformat (.ledcal.json): Standorte mit ihren Aufnahmen und markierten Panels, Einstellungen, eingestellte Werte.
import { SHOTS } from '../core/measure.js';

export const PROJECT_VERSION = 1;
export const ROLES = ['target', 'ref', 'off', 'wall'];
export const ROLE_NAMES = { target: 'Ziel', ref: 'Referenz', off: 'Aus' };

export function newStation(project, name) {
  const n = (project.nextStation = (project.nextStation || 1) + 0);
  project.nextStation = n + 1;
  return { id: `S${n}`, name: name || `Standort ${project.stations.filter((s) => (s.round || 0) === (project.round || 0)).length + 1}`, round: project.round || 0, files: {}, regions: [] };
}

export function newProject() {
  const p = {
    app: 'led-wall-kalibrator',
    version: PROJECT_VERSION,
    name: 'Neue Messung',
    round: 0,
    rounds: [{ name: 'Messung', applied: null }],
    stations: [],
    nextStation: 1,
    nextRegion: 1,
    flat: null, // Pfad der Flat-Field-Aufnahme
    current: {}, // Panelname -> { R, G, B }: in VMP eingestellte Werte
    settings: { inset: 0.15, vignette: 'auto', unit: 'percent' },
    pattern: { level: 100 },
  };
  p.stations.push(newStation(p));
  return p;
}

/** Ältere oder unvollständige Dateien auf den aktuellen Stand bringen. */
export function migrateProject(data) {
  const p = { ...newProject(), ...(data || {}) };
  p.settings = { ...newProject().settings, ...(data?.settings || {}) };
  p.pattern = { level: 100, ...(data?.pattern || {}) };
  p.rounds = Array.isArray(p.rounds) && p.rounds.length ? p.rounds : [{ name: 'Messung', applied: null }];
  p.stations = (Array.isArray(p.stations) ? p.stations : []).map((s) => ({
    id: String(s.id), name: s.name || 'Standort', round: Number(s.round) || 0,
    files: Object.fromEntries(Object.entries(s.files || {}).filter(([k, v]) => SHOTS.includes(k) && typeof v === 'string')),
    regions: (s.regions || []).filter((r) => Array.isArray(r.quad) && r.quad.length === 4).map((r) => ({ id: String(r.id), name: r.name || 'Panel', role: ROLES.includes(r.role) ? r.role : 'ref', quad: r.quad.map((q) => [Number(q[0]), Number(q[1])]), ...(r.wall ? { wall: String(r.wall) } : {}), ...(r.grid ? { grid: [Number(r.grid[0]) || 1, Number(r.grid[1]) || 1] } : {}), ...(r.cell ? { cell: [Number(r.cell[0]), Number(r.cell[1])] } : {}) })),
  }));
  p.round = Math.min(Math.max(0, Number(p.round) || 0), p.rounds.length - 1);
  if (!p.stations.some((s) => s.round === p.round)) p.stations.push(newStation(p));
  const maxS = Math.max(0, ...p.stations.map((s) => Number(String(s.id).replace(/\D/g, '')) || 0));
  p.nextStation = Math.max(Number(p.nextStation) || 1, maxS + 1);
  const maxR = Math.max(0, ...p.stations.flatMap((s) => s.regions.map((r) => Number(String(r.id).replace(/\D/g, '')) || 0)));
  p.nextRegion = Math.max(Number(p.nextRegion) || 1, maxR + 1);
  return p;
}

export const stationsOf = (p, round = p.round) => p.stations.filter((s) => (s.round || 0) === round);

/** Neues Panel. Name: nächste freie Nummer, beim Ziel „Ziel“. */
export function addRegion(project, station, quad, role = 'ref', name) {
  const all = new Set(stationsOf(project).flatMap((s) => s.regions.map((r) => r.name)));
  let nm = name;
  if (!nm) {
    if (role === 'target' && !all.has('Ziel')) nm = 'Ziel';
    else { let i = 1; while (all.has(`Panel ${i}`)) i++; nm = `Panel ${i}`; }
  }
  const r = { id: `R${project.nextRegion++}`, name: nm, role, quad };
  station.regions.push(r);
  return r;
}

/**
 * Nächste Runde (Kontrollmessung): Standorte und Panels übernehmen, Fotos leer.
 * applied: { [Panelname]: { R, G, B } } – die jetzt in VMP eingetragenen Werte.
 */
export function startRound(project, applied) {
  const old = stationsOf(project);
  project.rounds[project.round].applied = applied || null;
  if (applied) for (const [name, g] of Object.entries(applied)) project.current[name] = { ...(project.current[name] || {}), ...g };
  project.round = project.rounds.length;
  project.rounds.push({ name: `Kontrolle ${project.round}`, applied: null });
  for (const s of old) {
    const ns = newStation(project, s.name);
    ns.regions = s.regions.map((r) => ({ ...r, id: `R${project.nextRegion++}`, quad: r.quad.map((q) => [...q]) }));
    project.stations.push(ns);
  }
  if (!old.length) project.stations.push(newStation(project));
}

/**
 * Wand (Viereck mit Raster) in Kabinette teilen. Bestehende Kabinette dieser Wand werden ersetzt,
 * ihre Rolle (Ziel, Aus) bleibt nach Spalte/Zeile erhalten.
 */
export function splitWall(project, station, wall, splitQuad) {
  const [cols, rows] = wall.grid;
  const old = new Map(station.regions.filter((r) => r.wall === wall.id).map((r) => [`${r.cell[0]}/${r.cell[1]}`, r]));
  station.regions = station.regions.filter((r) => r.wall !== wall.id);
  const at = station.regions.indexOf(wall) + 1;
  const cells = splitQuad(wall.quad, cols, rows).map(({ col, row, quad }) => {
    const prev = old.get(`${col}/${row}`);
    return { id: prev?.id || `R${project.nextRegion++}`, name: prev?.name || `K ${col + 1}/${row + 1}`, role: prev?.role || 'ref', quad, wall: wall.id, cell: [col, row] };
  });
  station.regions.splice(at, 0, ...cells);
  return cells;
}
