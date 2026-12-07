// Electron-Hauptprozess: Fenster, Testbild auf der LED-Wand, Dateien, Menü, Updates.
import { app, BrowserWindow, ipcMain, screen, dialog, Menu, shell, clipboard } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { checkForUpdates, updatesEnabled } from './updater.js';
import { tr, setLang, getLang, LANGS } from '../shared/i18n.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const isMac = process.platform === 'darwin';

let mainWin = null;
let patternWin = null;
let patternState = { color: 'W', level: 100, displayId: null };

// Sprache: Deutsch ist Standard, die Wahl liegt in userData/settings.json
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
async function loadSettings() {
  try { return JSON.parse(await fs.readFile(settingsFile(), 'utf8')); } catch { return {}; }
}
async function changeLang(l) {
  setLang(l);
  const s = await loadSettings();
  s.lang = getLang();
  await fs.writeFile(settingsFile(), JSON.stringify(s)).catch(() => {});
  buildMenu();
  mainWin?.webContents.send('lang:changed', getLang());
}

function createMainWindow() {
  mainWin = new BrowserWindow({
    width: 1500,
    height: 940,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#1e1e1f',
    title: 'LED Wall Kalibrator',
    // Native Fensterleiste in die Werkzeugleiste integrieren (macOS: Ampel links, Windows: Schaltflächen rechts)
    ...(isMac
      ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 15 } }
      : process.platform === 'win32'
        ? { titleBarStyle: 'hidden', titleBarOverlay: { color: '#2b2b2d', symbolColor: '#ececee', height: 44 } }
        : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: false,
    },
  });
  mainWin.loadFile(path.join(ROOT, 'src', 'renderer', 'index.html'));
  mainWin.on('closed', () => {
    mainWin = null;
    closePattern();
  });
}

// ---------------- Bildschirme und Testbild
function listDisplays() {
  const primary = screen.getPrimaryDisplay();
  return screen.getAllDisplays().map((d, i) => ({
    id: d.id,
    index: i + 1,
    label: d.label || tr(`Bildschirm ${i + 1}`),
    bounds: d.bounds,
    pixelSize: { width: Math.round(d.bounds.width * d.scaleFactor), height: Math.round(d.bounds.height * d.scaleFactor) },
    primary: d.id === primary.id,
  }));
}

/** Vollbild in einer Farbe auf dem gewählten Bildschirm (der Ausgang, der zur LED-Wand geht). */
function openPattern(displayId, color, level) {
  const d = screen.getAllDisplays().find((x) => x.id === displayId);
  if (!d) return { ok: false, error: tr('Bildschirm nicht gefunden') };
  patternState = { color, level, displayId };
  if (patternWin && !patternWin.isDestroyed()) {
    const b = patternWin.getBounds();
    if (b.x === d.bounds.x && b.y === d.bounds.y) {
      patternWin.webContents.send('pattern:set', patternState);
      return { ok: true };
    }
    patternWin.close();
  }
  patternWin = new BrowserWindow({
    x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height,
    frame: false, show: false, backgroundColor: '#000000', hasShadow: false, enableLargerThanScreen: true,
    title: tr('Testbild'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: false, backgroundThrottling: false },
  });
  patternWin.loadFile(path.join(ROOT, 'src', 'pattern', 'pattern.html'));
  patternWin.webContents.on('did-finish-load', () => patternWin?.webContents.send('pattern:set', patternState));
  patternWin.once('ready-to-show', () => {
    if (!patternWin || patternWin.isDestroyed()) return;
    patternWin.setBounds(d.bounds);
    if (isMac) patternWin.setSimpleFullScreen(true);
    else patternWin.setFullScreen(true);
    patternWin.showInactive();
    mainWin?.focus();
  });
  patternWin.on('closed', () => {
    patternWin = null;
    mainWin?.webContents.send('pattern:closed');
  });
  return { ok: true };
}
function closePattern() {
  if (patternWin && !patternWin.isDestroyed()) patternWin.close();
  patternWin = null;
}

ipcMain.handle('displays:list', () => listDisplays());
ipcMain.handle('pattern:open', (_e, { displayId, color, level }) => openPattern(displayId, color, level));
ipcMain.handle('pattern:close', () => closePattern());
ipcMain.handle('pattern:isOpen', () => !!patternWin);
// Tastendruck im Testbild-Fenster (R, G, B, W, K, Esc) an das Hauptfenster weitergeben
ipcMain.on('pattern:key', (_e, key) => mainWin?.webContents.send('pattern:key', key));

ipcMain.handle('lang:get', () => getLang());
ipcMain.handle('lang:set', (_e, l) => changeLang(l));

// ---------------- Dateien
ipcMain.handle('file:read', async (_e, p, encoding) => {
  const buf = await fs.readFile(p);
  return encoding ? buf.toString(encoding) : buf;
});
ipcMain.handle('file:write', async (_e, p, data, encoding) => {
  await fs.mkdir(path.dirname(p), { recursive: true });
  if (data instanceof Uint8Array || Buffer.isBuffer(data)) await fs.writeFile(p, Buffer.from(data));
  else await fs.writeFile(p, data, encoding || 'utf8');
  return true;
});
ipcMain.handle('file:exists', async (_e, p) => {
  try { await fs.access(p); return true; } catch { return false; }
});
ipcMain.handle('dialog:open', async (_e, opts) => {
  const r = await dialog.showOpenDialog(mainWin, opts);
  return r.canceled ? null : r.filePaths;
});
ipcMain.handle('dialog:save', async (_e, opts) => {
  const r = await dialog.showSaveDialog(mainWin, opts);
  return r.canceled ? null : r.filePath;
});
ipcMain.handle('app:paths', () => ({ userData: app.getPath('userData'), documents: app.getPath('documents') }));
ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('shell:showItem', (_e, p) => shell.showItemInFolder(p));
ipcMain.handle('clipboard:write', (_e, text) => { clipboard.writeText(String(text)); return true; });

// ---------------- Menü
function buildMenu() {
  const send = (cmd) => () => mainWin?.webContents.send('menu', cmd);
  const template = [
    ...(isMac ? [{
      label: app.name,
      submenu: [
        { role: 'about', label: tr('Über LED Wall Kalibrator') },
        ...(updatesEnabled() ? [{ label: tr('Nach Updates suchen …'), click: () => checkForUpdates(mainWin, true) }] : []),
        { type: 'separator' },
        { role: 'services', label: tr('Dienste') },
        { type: 'separator' },
        { role: 'hide', label: tr('LED Wall Kalibrator ausblenden') },
        { role: 'hideOthers', label: tr('Andere ausblenden') },
        { role: 'unhide', label: tr('Alle einblenden') },
        { type: 'separator' },
        { role: 'quit', label: tr('LED Wall Kalibrator beenden') },
      ],
    }] : []),
    {
      label: tr('Datei'),
      submenu: [
        { label: tr('Neue Messung'), accelerator: 'CmdOrCtrl+N', click: send('new') },
        { label: tr('Messung öffnen …'), accelerator: 'CmdOrCtrl+O', click: send('open') },
        { label: tr('Speichern'), accelerator: 'CmdOrCtrl+S', click: send('save') },
        { label: tr('Speichern unter …'), accelerator: 'CmdOrCtrl+Shift+S', click: send('saveAs') },
        { type: 'separator' },
        { label: tr('RAW-Fotos laden …'), accelerator: 'CmdOrCtrl+I', click: send('loadRaw') },
        { label: tr('Bericht exportieren …'), accelerator: 'CmdOrCtrl+E', click: send('report') },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit', label: tr('Beenden') },
      ],
    },
    {
      label: tr('Bearbeiten'),
      submenu: [
        { label: tr('Rückgängig'), accelerator: 'CmdOrCtrl+Z', click: send('undo') },
        { label: tr('Wiederholen'), accelerator: isMac ? 'Cmd+Shift+Z' : 'Ctrl+Y', click: send('redo') },
        { type: 'separator' },
        { role: 'cut', label: tr('Ausschneiden') },
        { role: 'copy', label: tr('Kopieren') },
        { role: 'paste', label: tr('Einfügen') },
        { role: 'selectAll', label: tr('Alles auswählen') },
      ],
    },
    {
      label: tr('Testbild'),
      submenu: [
        ...[['R', 'Rot'], ['G', 'Grün'], ['B', 'Blau'], ['W', 'Weiß'], ['K', 'Schwarz']].map(([k, n]) => ({ label: tr(n), click: send(`pattern:${k}`) })),
        { type: 'separator' },
        { label: tr('Testbild schließen'), click: () => closePattern() },
      ],
    },
    {
      label: tr('Ansicht'),
      submenu: [
        { label: tr('Sprache'), submenu: LANGS.map(([id, name]) => ({ label: name, type: 'radio', checked: getLang() === id, click: () => changeLang(id) })) },
        { type: 'separator' },
        { role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'togglefullscreen' }],
    },
    {
      label: tr('Hilfe'),
      role: 'help',
      submenu: [
        { label: tr('Einführung anzeigen'), click: send('onboarding') },
        { label: tr('Projektseite auf GitHub'), click: () => shell.openExternal('https://github.com/BenjaminJMueller/led-wall-kalibrator') },
        { type: 'separator' },
        ...(!isMac && updatesEnabled() ? [{ label: tr('Nach Updates suchen …'), click: () => checkForUpdates(mainWin, true) }] : []),
        { label: `Version ${app.getVersion()}`, enabled: false },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(async () => {
  const settings = await loadSettings();
  setLang(settings.lang || 'de');
  buildMenu();
  createMainWindow();
  // Eine Update-Prüfung beim Start (höchstens alle 24 h), danach keine Abfragen im Hintergrund.
  setTimeout(() => checkForUpdates(mainWin, false), 8000);
  screen.on('display-removed', () => mainWin?.webContents.send('displays:changed'));
  screen.on('display-added', () => mainWin?.webContents.send('displays:changed'));
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => app.quit());
