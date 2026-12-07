// Minimale DNG-Datei (unkomprimiertes Bayer-Mosaik, RGGB) für Tests. LibRaw liest sie wie eine echte RAW-Datei.
import fs from 'node:fs';

const T = { BYTE: 1, ASCII: 2, SHORT: 3, LONG: 4, RATIONAL: 5, SRATIONAL: 10 };
const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 10: 8 };

export function writeDng(file, data, width, height, { black = 512, white = 16383, iso = 100, shutter = [1, 30], fnumber = [8, 1], model = 'Testkamera' } = {}) {
  const pixels = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const entries = [
    [254, T.LONG, [0]],
    [256, T.LONG, [width]],
    [257, T.LONG, [height]],
    [258, T.SHORT, [16]],
    [259, T.SHORT, [1]],
    [262, T.SHORT, [32803]],
    [271, T.ASCII, 'LEDTest'],
    [272, T.ASCII, model],
    [273, T.LONG, [0]], // StripOffsets, wird unten gesetzt
    [277, T.SHORT, [1]],
    [278, T.LONG, [height]],
    [279, T.LONG, [pixels.length]],
    [284, T.SHORT, [1]],
    [33421, T.SHORT, [2, 2]],
    [33422, T.BYTE, [0, 1, 1, 2]],
    [33434, T.RATIONAL, [shutter]],
    [33437, T.RATIONAL, [fnumber]],
    [34855, T.SHORT, [iso]],
    [50706, T.BYTE, [1, 4, 0, 0]],
    [50708, T.ASCII, `LEDTest ${model}`],
    [50714, T.LONG, [black]],
    [50717, T.LONG, [white]],
    [50721, T.SRATIONAL, [[10000, 10000], [0, 1], [0, 1], [0, 1], [10000, 10000], [0, 1], [0, 1], [0, 1], [10000, 10000]]],
    [50778, T.SHORT, [21]],
  ];
  const count = (t, v) => (t === T.ASCII ? Buffer.byteLength(v) + 1 : v.length);
  const ifdSize = 2 + entries.length * 12 + 4;
  let extra = 8 + ifdSize;
  const extras = [];
  const enc = (t, v) => {
    if (t === T.ASCII) return Buffer.concat([Buffer.from(v, 'latin1'), Buffer.alloc(1)]);
    const b = Buffer.alloc(count(t, v) * SIZE[t]);
    v.forEach((x, i) => {
      if (t === T.BYTE) b.writeUInt8(x, i);
      else if (t === T.SHORT) b.writeUInt16LE(x, i * 2);
      else if (t === T.LONG) b.writeUInt32LE(x, i * 4);
      else if (t === T.RATIONAL) { b.writeUInt32LE(x[0], i * 8); b.writeUInt32LE(x[1], i * 8 + 4); }
      else if (t === T.SRATIONAL) { b.writeInt32LE(x[0], i * 8); b.writeInt32LE(x[1], i * 8 + 4); }
    });
    return b;
  };
  const ifd = Buffer.alloc(ifdSize);
  ifd.writeUInt16LE(entries.length, 0);
  const bodies = entries.map(([, t, v]) => enc(t, v));
  // Platz für Werte > 4 Byte hinter dem IFD, danach die Pixel
  const offsets = bodies.map((b) => {
    if (b.length <= 4) return null;
    const o = extra;
    extra += b.length + (b.length & 1);
    extras.push(b, Buffer.alloc(b.length & 1));
    return o;
  });
  const stripOffset = extra;
  entries.forEach(([tag, t, v], i) => {
    const p = 2 + i * 12;
    ifd.writeUInt16LE(tag, p);
    ifd.writeUInt16LE(t, p + 2);
    ifd.writeUInt32LE(count(t, v), p + 4);
    if (tag === 273) ifd.writeUInt32LE(stripOffset, p + 8);
    else if (offsets[i] != null) ifd.writeUInt32LE(offsets[i], p + 8);
    else bodies[i].copy(ifd, p + 8);
  });
  const head = Buffer.alloc(8);
  head.write('II', 0, 'latin1');
  head.writeUInt16LE(42, 2);
  head.writeUInt32LE(8, 4);
  fs.writeFileSync(file, Buffer.concat([head, ifd, ...extras, pixels]));
}
