// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadPaletteV2 } from './palette.mjs';

const JSON_FILE = new URL('../../art-src/palette.json', import.meta.url);

describe('palette v2 loader', () => {
  it('matches art-src/palette.json in names, values and order', () => {
    const json = JSON.parse(readFileSync(JSON_FILE, 'utf8'));
    expect(json.version).toBe(1);
    expect(json.tokens).toHaveLength(48);
    const loaded = Object.entries(loadPaletteV2()).map(([name, hex]) => ({ name, hex }));
    expect(loaded).toEqual(json.tokens);
  });
});
