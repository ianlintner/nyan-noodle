// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { crc32, deflateSync } from 'node:zlib';
import { decodePng, encodePng, pngContainerErrors } from '../art/core.mjs';
import { expectPngEqual } from './png-equality.mjs';

const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};

/** Encode the same pixels with a different zlib level, as other Node builds do. */
const recompress = (w, h, rgba, level) => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

describe('PNG equality for committed art', () => {
  const rgba = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]);
  const committed = encodePng(2, 2, rgba);

  it('accepts different IDAT bytes for the same decoded pixels', () => {
    const regenerated = recompress(2, 2, rgba, 1);
    expect(Buffer.compare(regenerated, committed)).not.toBe(0);
    expectPngEqual(regenerated, committed, expect, 'compressed');
  });

  it('rejects a real pixel change', () => {
    const changed = encodePng(2, 2, new Uint8Array(rgba).fill(1, 0, 1));
    expect(() => expectPngEqual(changed, committed, expect, 'pixel')).toThrow();
  });

  it('rejects a real dimension change', () => {
    const resized = encodePng(1, 1, rgba.subarray(0, 4));
    expect(() => expectPngEqual(resized, committed, expect, 'size')).toThrow();
  });

  it('rejects a broken container even when the pixels decode', () => {
    // Flipping one bit of the IHDR CRC leaves the pixels intact but makes the
    // file invalid: Chromium refuses to draw it.
    const badCrc = Buffer.from(committed);
    badCrc[29] ^= 0x01;
    expect(pngContainerErrors(badCrc).length).toBeGreaterThan(0);
    expect(() => expectPngEqual(badCrc, committed, expect, 'crc')).toThrow();
    expect(() => expectPngEqual(committed, badCrc, expect, 'crc-ref')).toThrow();
    expect(() => decodePng(badCrc)).toThrow(/Invalid PNG container/);
    expect(pngContainerErrors(committed)).toEqual([]);

    // Truncating IEND, or appending junk, also breaks the container.
    const noIend = committed.subarray(0, committed.length - 12);
    const junk = Buffer.concat([committed, Buffer.from([0])]);
    expect(() => expectPngEqual(noIend, committed, expect, 'iend')).toThrow();
    expect(() => expectPngEqual(junk, committed, expect, 'junk')).toThrow();
  });

  it('rejects an IHDR that is not exactly 13 bytes', () => {
    // A zero-length IHDR passes a naive "IHDR first" check but makes decodePng
    // read past the chunk; the container must say so before decoding.
    const zeroIhdr = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0x49, 0x48, 0x44, 0x52, 0, 0, 0,
      0,
    ]);
    expect(pngContainerErrors(zeroIhdr).some((e) => /IHDR is 0 bytes/.test(e))).toBe(true);
    expect(() => decodePng(zeroIhdr)).toThrow(/Invalid PNG container/);
    expect(pngContainerErrors(committed)).toEqual([]);
  });
});
