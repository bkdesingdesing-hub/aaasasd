import assert from "node:assert/strict";
import test from "node:test";
import { encodeTiff, isSpotRed, separateRgba, DEFAULTS } from "./separador.mjs";

function pixel(rgba, options) {
  const { channels } = separateRgba(new Uint8Array(rgba), 1, 1, options);
  return [...channels];
}

function readIfd(file) {
  assert.equal(Buffer.from(file.slice(0, 2)).toString("ascii"), "II");
  assert.equal(file[2], 42);
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const ifd = view.getUint32(4, true);
  const count = view.getUint16(ifd, true);
  const tags = new Map();
  for (let index = 0; index < count; index += 1) {
    const entry = ifd + 2 + index * 12;
    const tag = view.getUint16(entry, true);
    const type = view.getUint16(entry + 2, true);
    const length = view.getUint32(entry + 4, true);
    const sizes = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8 };
    const bytes = sizes[type] * length;
    const valueAt = bytes > 4 ? view.getUint32(entry + 8, true) : entry + 8;
    tags.set(tag, { type, length, valueAt, bytes });
  }
  assert.equal(view.getUint32(ifd + 2 + count * 12, true), 0);
  return { view, tags };
}

test("el rojo puro se va a la tinta plana y sale de magenta y amarillo", () => {
  assert.deepEqual(pixel([255, 0, 0, 255]), [0, 0, 0, 0, 255]);
});

test("el rojo oscuro conserva el negro y la tinta plana", () => {
  assert.deepEqual(pixel([128, 0, 0, 255]), [0, 0, 0, 127, 255]);
});

test("azul, naranja, magenta, blanco, negro y transparente no usan la tinta roja", () => {
  assert.deepEqual(pixel([0, 0, 255, 255]), [255, 255, 0, 0, 0]);
  assert.equal(pixel([255, 128, 0, 255])[4], 0);
  assert.equal(pixel([255, 0, 255, 255])[4], 0);
  assert.deepEqual(pixel([255, 255, 255, 255]), [0, 0, 0, 0, 0]);
  assert.deepEqual(pixel([0, 0, 0, 255]), [0, 0, 0, 255, 0]);
  assert.deepEqual(pixel([255, 0, 0, 0]), [0, 0, 0, 0, 0]);
});

test("un rojo a media transparencia imprime media tinta", () => {
  assert.deepEqual(pixel([255, 0, 0, 128]), [0, 0, 0, 0, 128]);
});

test("sin calado, el rojo de proceso se queda junto a la tinta plana", () => {
  assert.deepEqual(pixel([255, 0, 0, 255], { knockout: 0 }), [0, 255, 255, 0, 255]);
});

test("al abrir el tono, el naranja entra en la tinta plana", () => {
  assert.deepEqual(pixel([255, 128, 0, 255], { hueWindow: 40 }), [0, 0, 0, 0, 255]);
});

test("un rojo apagado no entra en la tinta plana", () => {
  assert.equal(isSpotRed(136, 68, 68, DEFAULTS), false);
  assert.equal(pixel([136, 68, 68, 255])[4], 0);
});

test("el TIFF queda en CMYK de 5 canales con la tinta plana Rojo", () => {
  const separated = separateRgba(new Uint8Array([255, 0, 0, 255, 0, 0, 255, 255]), 2, 1);
  const file = encodeTiff({ ...separated, dpi: 300, spotName: "Rojo", inverted: true });
  const { view, tags } = readIfd(file);

  assert.equal(view.getUint16(tags.get(262).valueAt, true), 5);
  assert.equal(view.getUint16(tags.get(277).valueAt, true), 5);
  assert.equal(view.getUint16(tags.get(338).valueAt, true), 0);
  assert.equal(view.getUint16(tags.get(334).valueAt, true), 4);
  assert.equal(view.getUint32(tags.get(282).valueAt, true), 300);
  assert.equal(view.getUint16(tags.get(296).valueAt, true), 2);

  const bits = tags.get(258);
  for (let index = 0; index < 5; index += 1) {
    assert.equal(view.getUint16(bits.valueAt + index * 2, true), 8);
  }

  const strip = view.getUint32(tags.get(273).valueAt, true);
  assert.deepEqual([...file.slice(strip, strip + 5)], [255, 255, 255, 255, 0]);
  assert.deepEqual([...file.slice(strip + 5, strip + 10)], [0, 0, 255, 255, 255]);

  const irb = tags.get(34377);
  const block = file.slice(irb.valueAt, irb.valueAt + irb.bytes);
  const text = Buffer.from(block).toString("latin1");
  assert.equal([...text.matchAll(/8BIM/g)].length, 3);
  assert.ok(text.includes("\x04Rojo"));
  assert.ok(
    includesBytes(
      block,
      [
        0x00, 0x01, 0x00, 0x00, 0xff, 0xff, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x64, 0x02,
      ]
    )
  );
  assert.ok(includesBytes(block, [0x00, 0x52, 0x00, 0x6f, 0x00, 0x6a, 0x00, 0x6f]));
});

function includesBytes(haystack, needle) {
  outer: for (let start = 0; start <= haystack.length - needle.length; start += 1) {
    for (let index = 0; index < needle.length; index += 1) {
      if (haystack[start + index] !== needle[index]) continue outer;
    }
    return true;
  }
  return false;
}

test("la polaridad estándar guarda 255 como tinta al 100%", () => {
  const separated = separateRgba(new Uint8Array([255, 0, 0, 255]), 1, 1);
  const file = encodeTiff({ ...separated, inverted: false });
  const { view, tags } = readIfd(file);
  const strip = view.getUint32(tags.get(273).valueAt, true);
  assert.deepEqual([...file.slice(strip, strip + 5)], [0, 0, 0, 0, 255]);
});
