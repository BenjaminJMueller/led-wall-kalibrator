// RAW-Datei lesen: LibRaw (als WebAssembly, läuft in einem eigenen Worker) liefert das unveränderte
// Sensormosaik und die Metadaten, binMosaic() fasst es zum linearen Messbild zusammen.
import LibRaw from '../../node_modules/libraw-wasm/dist/index.js';
import { binMosaic, unsupportedReason, exposureOf } from '../core/raw.js';
import { tr } from '../shared/i18n.js';

export const RAW_EXTENSIONS = ['arw', 'srf', 'sr2', 'dng', 'cr2', 'cr3', 'crw', 'nef', 'nrw', 'raf', 'orf', 'rw2', 'pef', 'srw', '3fr', 'iiq', 'erf', 'kdc', 'mos', 'mrw', 'x3f'];
export const isRaw = (p) => RAW_EXTENSIONS.includes(String(p).split('.').pop().toLowerCase());

/** bytes: Uint8Array der Datei. Rückgabe: Messbild { w, h, bin, width, height, ch, clip, exp, white }. */
export async function decodeRaw(bytes) {
  const lr = new LibRaw();
  try {
    await lr.open(bytes, { noAutoBright: true, outputBps: 16, useCameraWb: false, halfSize: true });
    const meta = await lr.metadata(true);
    const why = unsupportedReason(meta);
    if (why) throw new Error(tr(why));
    const raw = await lr.rawImageData();
    if (!raw?.data?.length) throw new Error(tr('Die Datei enthält keine Sensordaten.'));
    const img = binMosaic(raw, meta);
    img.exp = exposureOf(meta);
    // Höchster Wert im Bild (0…1), zur Kontrolle der Belichtung
    let peak = 0;
    for (let c = 0; c < 3; c++) for (const v of img.ch[c]) if (v > peak) peak = v;
    img.peak = peak;
    return img;
  } finally {
    lr.dispose(); // Worker beenden, Speicher sofort freigeben (eine 61-MP-Datei belegt einige 100 MB)
  }
}
