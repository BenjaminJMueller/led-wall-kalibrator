// Brücke zwischen Renderer und Hauptprozess (bewusst schmal gehalten).
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const on = (channel) => (cb) => {
  const h = (_e, msg) => cb(msg);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
};

contextBridge.exposeInMainWorld('api', {
  platform: process.platform,
  getLang: () => ipcRenderer.invoke('lang:get'),
  setLang: (l) => ipcRenderer.invoke('lang:set', l),
  onLangChanged: on('lang:changed'),
  listDisplays: () => ipcRenderer.invoke('displays:list'),
  onDisplaysChanged: on('displays:changed'),
  openPattern: (displayId, color, level) => ipcRenderer.invoke('pattern:open', { displayId, color, level }),
  closePattern: () => ipcRenderer.invoke('pattern:close'),
  patternOpen: () => ipcRenderer.invoke('pattern:isOpen'),
  onPatternClosed: on('pattern:closed'),
  onPatternKey: on('pattern:key'),
  // nur im Testbild-Fenster
  onPatternSet: on('pattern:set'),
  patternKey: (key) => ipcRenderer.send('pattern:key', key),
  readFile: (p, encoding) => ipcRenderer.invoke('file:read', p, encoding),
  writeFile: (p, data, encoding) => ipcRenderer.invoke('file:write', p, data, encoding),
  exists: (p) => ipcRenderer.invoke('file:exists', p),
  openDialog: (opts) => ipcRenderer.invoke('dialog:open', opts),
  saveDialog: (opts) => ipcRenderer.invoke('dialog:save', opts),
  paths: () => ipcRenderer.invoke('app:paths'),
  version: () => ipcRenderer.invoke('app:version'),
  showItem: (p) => ipcRenderer.invoke('shell:showItem', p),
  pathForFile: (f) => webUtils.getPathForFile(f),
  copyText: (t) => ipcRenderer.invoke('clipboard:write', t),
  onMenu: on('menu'),
  onUpdateStatus: on('update:status'),
});
