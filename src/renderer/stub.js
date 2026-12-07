// Ersatz für window.api, wenn die Oberfläche ohne Electron im Browser läuft
// (Design-Vorschau, automatisierte Tests). Dateien werden per fetch gelesen.
export function makeBrowserStub() {
  const mem = new Map();
  const noop = () => () => {};
  const langCbs = new Set();
  let lang = new URLSearchParams(location.search).get('lang');
  try { lang ||= localStorage.getItem('ledcal.lang'); } catch { /* egal */ }
  return {
    platform: 'browser',
    getLang: async () => lang || 'de',
    setLang: async (l) => { lang = l; try { localStorage.setItem('ledcal.lang', l); } catch { /* egal */ } langCbs.forEach((cb) => cb(l)); },
    onLangChanged: (cb) => { langCbs.add(cb); return () => langCbs.delete(cb); },
    listDisplays: async () => [
      { id: 1, index: 1, label: 'Eingebaut', bounds: { x: 0, y: 0, width: 1512, height: 982 }, pixelSize: { width: 3024, height: 1964 }, primary: true },
      { id: 2, index: 2, label: 'NovaStar KU20 (HDMI)', bounds: { x: 1512, y: 0, width: 1920, height: 1080 }, pixelSize: { width: 1920, height: 1080 }, primary: false },
    ],
    onDisplaysChanged: noop,
    openPattern: async (displayId, color, level) => { window.__pattern = { displayId, color, level }; return { ok: true }; },
    closePattern: async () => { window.__pattern = null; },
    patternOpen: async () => !!window.__pattern,
    onPatternClosed: noop,
    onPatternKey: noop,
    readFile: async (p, enc) => {
      if (mem.has(p)) return mem.get(p);
      const r = await fetch(p);
      if (!r.ok) throw new Error(`${p}: ${r.status}`);
      return enc ? r.text() : new Uint8Array(await r.arrayBuffer());
    },
    writeFile: async (p, d) => { mem.set(p, d); return true; },
    exists: async (p) => mem.has(p),
    openDialog: async () => null,
    saveDialog: async () => null,
    paths: async () => ({ userData: '/__mem', documents: '/__mem' }),
    version: async () => 'dev',
    showItem: async () => {},
    copyText: async (t) => { window.__clipboard = t; return true; },
    onMenu: noop,
    onUpdateStatus: noop,
  };
}
