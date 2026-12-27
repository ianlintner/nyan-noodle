// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { crc32, deflateSync } from 'node:zlib';
import { encodePng } from '../art/core.mjs';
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
});
