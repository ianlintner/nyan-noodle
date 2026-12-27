// @vitest-environment node
import { decodePng, pngContainerErrors } from '../art/core.mjs';

/**
 * Compare a regenerated PNG against the committed file by its decoded pixels.
 *
 * The art pipeline uses zlib.deflateSync for IDAT; zlib's compressed bytes are
 * not stable across Node/zlib builds, even though the pixels are. Comparing
 * the decoded RGBA keeps this a byte-exact check of the artwork while letting
 * the test suite run on any supported Node version. Both files must still be
 * valid PNG containers (signature, chunk CRCs, IHDR..IEND order): a file a
 * browser cannot draw is not equal to one it can, even if its pixels match.
 * Non-PNG outputs (atlas JSON) still have to match byte-for-byte.
 *
 * Buffers are compared natively and `expect` only runs on mismatch: handing a
 * multi-megapixel sheet's typed array to the assertion library builds a diff of
 * every channel and took ~12 s per sheet for a 4168x4232 contact sheet, long
 * enough to blow the test's timeout on a loaded CI runner.
 */
export function expectPngEqual(actual, committed, expect, label) {
  const problems = (bytes, which) =>
    pngContainerErrors(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)).map(
      (problem) => `${which} PNG container: ${problem}`,
    );
  const broken = [...problems(actual, 'regenerated'), ...problems(committed, 'committed')];
  if (broken.length) expect(broken, `${label}: PNG container`).toEqual([]);
  const decoded = decodePng(actual);
  const reference = decodePng(committed);
  const dimensions = decoded.w === reference.w && decoded.h === reference.h;
  if (!dimensions) {
    expect([decoded.w, decoded.h], `${label}: dimensions`).toEqual([reference.w, reference.h]);
  }
  // One native comparison: multi-megabyte sheets must not build an assertion diff.
  const pixels = Buffer.from(
    decoded.rgba.buffer,
    decoded.rgba.byteOffset,
    decoded.rgba.byteLength,
  ).equals(
    Buffer.from(reference.rgba.buffer, reference.rgba.byteOffset, reference.rgba.byteLength),
  );
  expect(pixels, `${label}: pixels`).toBe(true);
}
