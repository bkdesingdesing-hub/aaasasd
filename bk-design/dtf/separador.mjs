/**
 * Separa un PNG (RGBA) a CMYK + un canal de tinta plana roja
 * y lo guarda como TIFF de 5 canales para un RIP de DTF.
 *
 * Los valores lógicos de tinta van de 0 (sin tinta) a 255 (100%).
 * Al escribir el TIFF se puede invertir, que es como Photoshop
 * guarda el CMYK: 0 = 100% de tinta.
 */

export const DEFAULTS = {
  hueWindow: 24,
  minSaturation: 0.4,
  minLightness: 0.06,
  maxLightness: 0.98,
  coverage: 1,
  knockout: 1,
};

export function rgbToHsl(r, g, b) {
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h;
  if (max === R) h = ((G - B) / d) % 6;
  else if (max === G) h = (B - R) / d + 2;
  else h = (R - G) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h, s, l };
}

export function isSpotRed(r, g, b, options) {
  const { h, s, l } = rgbToHsl(r, g, b);
  const nearRed = h <= options.hueWindow || h >= 360 - options.hueWindow;
  return (
    nearRed &&
    s >= options.minSaturation &&
    l >= options.minLightness &&
    l <= options.maxLightness
  );
}

function rgbToCmyk255(r, g, b) {
  const k = 255 - Math.max(r, g, b);
  if (k === 255) return [0, 0, 0, 255];
  const scale = 255 - k;
  const c = Math.round(((255 - r - k) * 255) / scale);
  const m = Math.round(((255 - g - k) * 255) / scale);
  const y = Math.round(((255 - b - k) * 255) / scale);
  return [c, m, y, k];
}

function clampByte(value) {
  if (value < 0) return 0;
  if (value > 255) return 255;
  return value;
}

export function separateRgba(rgba, width, height, options = {}) {
  const opt = { ...DEFAULTS, ...options };
  if (rgba.length !== width * height * 4) {
    throw new Error("El buffer RGBA no coincide con el tamaño de la imagen.");
  }

  const channels = new Uint8Array(width * height * 5);
  let spotPixels = 0;

  for (let i = 0, p = 0; i < rgba.length; i += 4, p += 5) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const alpha = rgba[i + 3] / 255;
    if (alpha <= 0) continue;

    const [c0, m0, y0, k0] = rgbToCmyk255(r, g, b);
    const spot = isSpotRed(r, g, b, opt) ? opt.coverage : 0;
    const knock = spot * opt.knockout;

    channels[p] = clampByte(Math.round(c0 * alpha));
    channels[p + 1] = clampByte(Math.round(m0 * (1 - knock) * alpha));
    channels[p + 2] = clampByte(Math.round(y0 * (1 - knock) * alpha));
    channels[p + 3] = clampByte(Math.round(k0 * alpha));
    channels[p + 4] = clampByte(Math.round(spot * alpha * 255));
    if (channels[p + 4] > 0) spotPixels += 1;
  }

  return { channels, width, height, spotPixels };
}

function latin1(text) {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) out[i] = text.charCodeAt(i) & 255;
  return out;
}

function utf16be(text) {
  const out = new Uint8Array(text.length * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < text.length; i += 1) {
    view.setUint16(i * 2, text.charCodeAt(i), false);
  }
  return out;
}

function concat(parts) {
  let length = 0;
  for (const part of parts) length += part.length;
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function pascalField(name) {
  const bytes = latin1(name);
  const raw = new Uint8Array(1 + bytes.length);
  raw[0] = bytes.length;
  raw.set(bytes, 1);
  if (raw.length % 2 === 0) return raw;
  const padded = new Uint8Array(raw.length + 1);
  padded.set(raw, 0);
  return padded;
}

function psResource(id, data) {
  const name = pascalField("");
  const header = new Uint8Array(4 + 2 + name.length + 4);
  header.set(latin1("8BIM"), 0);
  const view = new DataView(header.buffer);
  view.setUint16(4, id, false);
  header.set(name, 6);
  view.setUint32(6 + name.length, data.length, false);
  const pad = data.length % 2 === 1 ? new Uint8Array(1) : new Uint8Array(0);
  return concat([header, data, pad]);
}

function cleanSpotName(name) {
  const trimmed = String(name || "").replace(/\0/g, "").trim();
  const safe = trimmed.slice(0, 31);
  return safe || "Rojo";
}

export function buildSpotIrb(spotName) {
  const name = cleanSpotName(spotName);

  const pascal = new Uint8Array(1 + name.length);
  pascal[0] = name.length;
  pascal.set(latin1(name), 1);

  const unicode = new Uint8Array(4 + name.length * 2);
  const unicodeView = new DataView(unicode.buffer);
  unicodeView.setUint32(0, name.length, false);
  unicode.set(utf16be(name), 4);

  const display = new Uint8Array(2 + 13);
  const displayView = new DataView(display.buffer);
  displayView.setUint16(0, 1, false);
  displayView.setUint16(2, 0, false);
  displayView.setUint16(4, 65535, false);
  displayView.setUint16(6, 0, false);
  displayView.setUint16(8, 0, false);
  displayView.setUint16(10, 0, false);
  displayView.setUint16(12, 100, false);
  display[14] = 2;

  return concat([
    psResource(0x03ee, pascal),
    psResource(0x0415, unicode),
    psResource(0x0435, display),
  ]);
}

const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8 };

function u16Bytes(values) {
  const out = new Uint8Array(values.length * 2);
  const view = new DataView(out.buffer);
  values.forEach((value, index) => view.setUint16(index * 2, value, true));
  return out;
}

function rational(numerator, denominator) {
  const out = new Uint8Array(8);
  const view = new DataView(out.buffer);
  view.setUint32(0, numerator, true);
  view.setUint32(4, denominator, true);
  return out;
}

function ascii(text) {
  return latin1(`${text}\0`);
}

export function encodeTiff({
  channels,
  width,
  height,
  dpi = 300,
  spotName = "Rojo",
  inverted = true,
}) {
  if (channels.length !== width * height * 5) {
    throw new Error("El TIFF espera 5 canales: C, M, Y, K y tinta plana.");
  }

  const stored = inverted ? invertInk(channels) : channels;
  const irb = buildSpotIrb(spotName);
  const description = ascii(`CMYK + tinta plana ${cleanSpotName(spotName)} para DTF`);
  const software = ascii("BK Design DTF");
  const inkNames = latin1("cyan\0magenta\0yellow\0black\0");

  const entries = [
    { tag: 256, type: 4, count: 1, data: width },
    { tag: 257, type: 4, count: 1, data: height },
    { tag: 258, type: 3, count: 5, data: u16Bytes([8, 8, 8, 8, 8]) },
    { tag: 259, type: 3, count: 1, data: 1 },
    { tag: 262, type: 3, count: 1, data: 5 },
    { tag: 270, type: 2, count: description.length, data: description },
    { tag: 273, type: 4, count: 1, data: 0 },
    { tag: 277, type: 3, count: 1, data: 5 },
    { tag: 278, type: 4, count: 1, data: height },
    { tag: 279, type: 4, count: 1, data: stored.length },
    { tag: 282, type: 5, count: 1, data: rational(dpi, 1) },
    { tag: 283, type: 5, count: 1, data: rational(dpi, 1) },
    { tag: 284, type: 3, count: 1, data: 1 },
    { tag: 296, type: 3, count: 1, data: 2 },
    { tag: 305, type: 2, count: software.length, data: software },
    { tag: 332, type: 3, count: 1, data: 1 },
    { tag: 333, type: 2, count: inkNames.length, data: inkNames },
    { tag: 334, type: 3, count: 1, data: 4 },
    { tag: 338, type: 3, count: 1, data: 0 },
    { tag: 34377, type: 1, count: irb.length, data: irb },
  ].sort((a, b) => a.tag - b.tag);

  const ifdSize = 2 + entries.length * 12 + 4;
  let cursor = 8 + ifdSize;

  for (const entry of entries) {
    const byteLength = TYPE_SIZE[entry.type] * entry.count;
    entry.byteLength = byteLength;
    if (entry.tag === 273 || byteLength <= 4) {
      entry.inline = true;
    } else {
      if (cursor % 2) cursor += 1;
      entry.inline = false;
      entry.offset = cursor;
      cursor += byteLength;
      if (byteLength % 2) cursor += 1;
    }
  }

  const stripOffset = cursor;
  const file = new Uint8Array(stripOffset + stored.length);
  const view = new DataView(file.buffer);
  view.setUint16(0, 0x4949, true);
  view.setUint16(2, 42, true);
  view.setUint32(4, 8, true);
  view.setUint16(8, entries.length, true);

  let pointer = 10;
  for (const entry of entries) {
    view.setUint16(pointer, entry.tag, true);
    view.setUint16(pointer + 2, entry.type, true);
    view.setUint32(pointer + 4, entry.count, true);
    if (entry.tag === 273) {
      view.setUint32(pointer + 8, stripOffset, true);
    } else if (entry.inline) {
      writeInline(file, view, pointer + 8, entry);
    } else {
      view.setUint32(pointer + 8, entry.offset, true);
      file.set(asBytes(entry.data), entry.offset);
    }
    pointer += 12;
  }
  view.setUint32(pointer, 0, true);
  file.set(stored, stripOffset);
  return file;
}

function invertInk(channels) {
  const out = new Uint8Array(channels.length);
  for (let i = 0; i < channels.length; i += 1) out[i] = 255 - channels[i];
  return out;
}

function asBytes(data) {
  if (data instanceof Uint8Array) return data;
  throw new Error("El valor del tag TIFF no es un bloque de bytes.");
}

function writeInline(file, view, offset, entry) {
  if (typeof entry.data === "number") {
    if (entry.type === 3) view.setUint16(offset, entry.data, true);
    else if (entry.type === 4) view.setUint32(offset, entry.data, true);
    else if (entry.type === 1) file[offset] = entry.data;
    else throw new Error(`No se puede escribir el tipo TIFF ${entry.type}.`);
    return;
  }
  file.set(asBytes(entry.data), offset);
}
