// @vitest-environment node
import { decodePng } from '../art/core.mjs';

const IHDR_LENGTH = 29; // 8-byte signature + 4-byte length + 'IHDR' + 13-byte header.

/** @returns {Buffer} a Buffer view over any Uint8Array, without copying. */
const bufferOf = (bytes) => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/**
 * Compare a regenerated PNG against the committed file by its decoded pixels.
 *
 * The art pipeline uses zlib.deflateSync for IDAT; zlib's compressed bytes are
 * not stable across Node/zlib builds, even though the pixels are. Comparing
 * the signature/IHDR plus the decoded RGBA keeps this a byte-exact check of the
 * artwork while letting the test suite run on any supported Node version.
 * Non-PNG outputs (atlas JSON) still have to match byte-for-byte.
 *
 * Buffers are compared natively and `expect` only runs on mismatch: handing a
 * multi-megapixel sheet's typed array to the assertion library builds a diff of
 * every channel and took ~12 s per sheet for a 4168x4232 contact sheet, long
 * enough to blow the test's timeout on a loaded CI runner.
 */
export function expectPngEqual(actual, committed, expect, label) {
  const signature = bufferOf(actual.subarray(0, 8)).equals(bufferOf(committed.subarray(0, 8)));
  const header = bufferOf(actual.subarray(0, IHDR_LENGTH)).equals(
    bufferOf(committed.subarray(0, IHDR_LENGTH)),
  );
  const decoded = decodePng(actual);
  const reference = decodePng(committed);
  const dimensions = decoded.w === reference.w && decoded.h === reference.h;
  const pixels = bufferOf(decoded.rgba).equals(bufferOf(reference.rgba));
  if (signature && header && dimensions && pixels) return;
  // Report the first mismatch, with the label, the way the other checks do.
  if (!signature) {
    expect(bufferOf(actual.subarray(0, 8)), `${label}: PNG signature`).toEqual(
      bufferOf(committed.subarray(0, 8)),
    );
  }
  if (!header) {
    expect(bufferOf(actual.subarray(0, IHDR_LENGTH)), `${label}: PNG header`).toEqual(
      bufferOf(committed.subarray(0, IHDR_LENGTH)),
    );
  }
  if (!dimensions) {
    expect([decoded.w, decoded.h], `${label}: dimensions`).toEqual([reference.w, reference.h]);
  }
  expect(pixels, `${label}: pixels`).toBe(true);
}
