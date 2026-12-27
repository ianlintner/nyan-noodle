// @vitest-environment node
import { decodePng } from '../art/core.mjs';

const IHDR_LENGTH = 29; // 8-byte signature + 4-byte length + 'IHDR' + 13-byte header.

/**
 * Compare a regenerated PNG against the committed file by its decoded pixels.
 *
 * The art pipeline uses zlib.deflateSync for IDAT; zlib's compressed bytes are
 * not stable across Node/zlib builds, even though the pixels are. Comparing
 * the signature/IHDR plus the decoded RGBA keeps this a byte-exact check of the
 * artwork while letting the test suite run on any supported Node version.
 * Non-PNG outputs (atlas JSON) still have to match byte-for-byte.
 */
export function expectPngEqual(actual, committed, expect, label) {
  if (!committed.subarray(0, 8).equals(actual.subarray(0, 8))) {
    expect(actual.subarray(0, 8)).toEqual(committed.subarray(0, 8));
  }
  expect(actual.subarray(0, IHDR_LENGTH), `${label}: PNG header`).toEqual(
    committed.subarray(0, IHDR_LENGTH),
  );
  const decoded = decodePng(actual);
  const reference = decodePng(committed);
  expect([decoded.w, decoded.h], `${label}: dimensions`).toEqual([reference.w, reference.h]);
  expect(Buffer.from(decoded.rgba), `${label}: pixels`).toEqual(Buffer.from(reference.rgba));
}
