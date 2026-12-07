// App starten, Einführung, Demo, echte RAW-Dateien (DNG) über LibRaw, Ergebnis prüfen, Screenshots.
// Aufruf: xvfb-run -a node test/e2e/smoke.mjs [ausgabeordner]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { writeDng } from '../dng.js';
import { makeMosaic } from '../../src/core/synth.js';
const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const outDir = process.argv[2] || path.join(root, 'test-output');
fs.mkdirSync(outDir, { recursive: true });

// Testdateien: künstliche Wand als DNG (2400 × 1600, RGGB, 14 Bit). Dateinamen mit Farbe.
const rawDir = fs.mkdtempSync('/tmp/ledcal-raw-');
const files = {};
for (const [k, n] of [['R', 'rot'], ['G', 'gruen'], ['B', 'blau'], ['W', 'weiss'], ['K', 'schwarz']]) {
  files[k] = path.join(rawDir, `DSC0001_${n}.dng`);
  writeDng(files[k], makeMosaic(k, 2400, 1600), 2400, 1600);
}

const userData = fs.mkdtempSync('/tmp/ledcal-');
const app = await electron.launch({
  executablePath: process.env.APP_EXEC || require(path.join(root, 'node_modules/electron')),
  args: [...(process.env.APP_EXEC ? [] : [root]), '--no-sandbox', `--user-data-dir=${userData}`],
  cwd: root,
  env: { ...process.env, LANG: 'de_DE.UTF-8' },
});
const errors = [];
const win = await app.firstWindow();
win.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/Electron Security Warning/.test(m.text()))) errors.push(`${m.type()}: ${m.text()}`); });
win.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
await win.setViewportSize({ width: 1500, height: 940 }).catch(() => {});
if (process.env.THEME) await win.emulateMedia({ colorScheme: process.env.THEME });
await win.waitForFunction(() => window.__app?.ready, null, { timeout: 30000 }).catch((e) => { console.error(errors); throw e; });
const shot = async (name) => { await win.waitForTimeout(350); await win.screenshot({ path: path.join(outDir, `${name}.png`) }); };
const check = (cond, msg) => { if (!cond) errors.push(`error: ${msg}`); };

// Einführung
await win.waitForSelector('#onboarding:not(.hidden) .sheet', { timeout: 10000 });
await shot('00-einfuehrung-1');
await win.click('#obNext'); await shot('00-einfuehrung-2');
await win.click('#obNext');
await win.click('#obDemo');
await win.waitForFunction(() => window.__app.S.result?.targets?.length, null, { timeout: 20000 });
await shot('00-einfuehrung-3');
await win.click('#obNext');

// Demo: Ergebnis
await win.waitForTimeout(300);
const demo = await win.evaluate(() => { const t = window.__app.S.result.targets[0]; return { name: t.name, R: t.shots.R.ratio, G: t.shots.G.ratio, B: t.shots.B.ratio, newR: t.gains.R.value, vig: window.__app.S.result.vignette.mode }; });
check(Math.abs(demo.R - 1.06) < 0.008 && Math.abs(demo.B - 0.97) < 0.008 && Math.abs(demo.G - 1) < 0.008, `Demo-Ergebnis ${JSON.stringify(demo)}`);
check(demo.vig === 'auto', 'Vignettierung in der Demo geschätzt');
await shot('03-ergebnis');
await win.click('#viewMode [data-view=dev]');
await shot('03b-abweichung');
await win.click('#viewMode [data-view=photo]');
await win.click('#modes [data-mode=mark]');
await shot('02-markieren');
await win.click('#modes [data-mode=shoot]');
await shot('01-aufnehmen');
await win.click('#modes [data-mode=check]');
await shot('04-kontrolle');

// Englisch
await win.evaluate(() => window.api.setLang('en'));
await win.waitForTimeout(300);
await win.click('#modes [data-mode=result]');
await shot('05-englisch');
await win.evaluate(() => window.api.setLang('de'));

// Eigene Messung mit echten RAW-Dateien (DNG über LibRaw)
await win.evaluate(async () => { await window.__app.applyProject((await import('../shared/project.js')).newProject()); });
await win.evaluate((f) => window.__app.assignFiles(window.__app.S.project.stations[0], Object.values(f)), files);
await win.waitForFunction(() => { const s = window.__app.S; const st = s.project.stations[0]; return ['R', 'G', 'B', 'W', 'K'].every((k) => s.images[st.id]?.[k]); }, null, { timeout: 60000 })
  .catch(() => errors.push(`error: DNG nicht gelesen ${JSON.stringify(Object.values(errors).slice(-3))}`));
const assigned = await win.evaluate(() => { const s = window.__app.S; const st = s.project.stations[0]; return { files: Object.fromEntries(Object.entries(st.files).map(([k, v]) => [k, v.split('/').pop()])), status: s.status[st.id], img: s.images[st.id]?.R && { w: s.images[st.id].R.w, h: s.images[st.id].R.h, bin: s.images[st.id].R.bin, exp: s.images[st.id].R.exp } }; });
check(assigned.files.R?.includes('rot') && assigned.files.G?.includes('gruen') && assigned.files.K?.includes('schwarz'), `Farben aus Dateinamen ${JSON.stringify(assigned.files)}`);
check(assigned.img && assigned.img.w * assigned.img.bin === 2400, `Bildgröße ${JSON.stringify(assigned.img)}`);
// Wand aufziehen (wie mit der Maus): Werkzeug W, Rechteck über die Wand
await win.click('#modes [data-mode=mark]');
await win.keyboard.press('w');
const box = await win.evaluate(() => { const v = window.__app.view; const a = v.toScreen([0.15, 0.15]), b = v.toScreen([0.85, 0.85]); const r = v.cv.getBoundingClientRect(); return [a[0] + r.left, a[1] + r.top, b[0] + r.left, b[1] + r.top]; });
await win.mouse.move(box[0], box[1]);
await win.mouse.down();
await win.mouse.move((box[0] + box[2]) / 2, (box[1] + box[3]) / 2, { steps: 4 });
await win.mouse.move(box[2], box[3], { steps: 4 });
await win.mouse.up();
await win.waitForTimeout(200);
const wall = await win.evaluate(() => { const st = window.__app.S.project.stations[0]; return { walls: st.regions.filter((r) => r.role === 'wall').length, cells: st.regions.filter((r) => r.wall).length }; });
check(wall.walls === 1 && wall.cells === 8, `Wand aufgezogen ${JSON.stringify(wall)}`);
// Raster 6 × 2 einstellen, Kabinett 4/1 als Ziel
await win.evaluate(() => { const st = window.__app.S.project.stations[0]; window.__app.setGrid(st.regions.find((r) => r.role === 'wall'), 6, 2); });
await win.evaluate(() => { const st = window.__app.S.project.stations[0]; window.__app.setRole(st.regions.find((r) => r.name === 'K 4/1'), 'target'); });
await win.waitForFunction(() => window.__app.S.result?.targets?.[0]?.shots?.B, null, { timeout: 10000 }).catch(() => {});
await win.keyboard.press('v');
await shot('06-raw-markiert');
const real = await win.evaluate(() => { const t = window.__app.S.result?.targets[0]; return t && { R: t.shots.R?.ratio, G: t.shots.G?.ratio, B: t.shots.B?.ratio }; });
check(real && Math.abs(real.R - 1.06) < 0.012 && Math.abs(real.G - 1) < 0.012 && Math.abs(real.B - 0.97) < 0.012, `RAW-Ergebnis ${JSON.stringify(real)}`);
await win.click('#modes [data-mode=result]');
await shot('07-raw-ergebnis');

// Kontrollmessung: neue Runde mit denselben Panels
await win.click('#modes [data-mode=check]');
await win.click('#btnNextRound');
await win.waitForTimeout(300);
const round = await win.evaluate(() => { const p = window.__app.S.project; return { round: p.round, stations: p.stations.filter((s) => s.round === 1).map((s) => s.regions.length), cur: p.current['K 4/1'] }; });
check(round.round === 1 && round.stations[0] === 13 && Math.abs(round.cur.R - 94.3) < 1.2, `Kontrollrunde ${JSON.stringify(round)}`);
await shot('08-kontrollrunde');

// Testbild (Fenster auf dem einzigen Bildschirm geht nicht: Hinweis statt Absturz)
await win.click('#btnPattern');
await win.waitForTimeout(300);

// Autosave und Neustart
await win.waitForTimeout(1500);
await app.close();
check(fs.existsSync(path.join(userData, 'autosave.ledcal.json')), 'Autosave geschrieben');

if (errors.length) {
  console.error('Fehler:\n' + errors.join('\n'));
  process.exit(1);
}
console.log(`E2E ok, Screenshots in ${outDir}`);
