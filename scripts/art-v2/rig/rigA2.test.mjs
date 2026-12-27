// @vitest-environment node
// NN-A2.3 rig contract: full 12-coat x 11-animation matrix, animated frame
// distinctness (including the loop seam validate.mjs skips) and trim/silhouette.
//
// Scope: pixels-only. The new coat keys, animations and accessory overlays are
// generated into the atlas for later runtime consumption; wiring the 12 coats
// into V2_COATS / CatAnim / resolveCoat (and retiring sakura -> white) is
// explicitly deferred to NN-G5. Do not treat the unchanged client renderers as
// a regression of this ticket.
import { describe, expect, it } from 'vitest';
import { ANIMATIONS, FRAMES, CATEGORIES } from '../manifest.mjs';
import { buildFrames } from '../build.mjs';
import { COATS_A2, COAT_IDS_A2 } from './coatsA2.mjs';
import { NEW_ANIMS, ALL_COUNTS, a2CatFrames } from './animsA2.mjs';
import { A2_ACCESSORY_IDS, a2AccessoryFrames } from './accessoriesA2.mjs';

/** Count 4-connected opaque components: every cat must be one silhouette. */
const opaqueComponents = (image) => {
  const seen = new Uint8Array(image.w * image.h);
  let components = 0;
  for (let y = 0; y < image.h; y++)
    for (let x = 0; x < image.w; x++) {
      const start = y * image.w + x;
      if (seen[start] || image.rgba[start * 4 + 3] === 0) continue;
      components++;
      const queue = [start];
      seen[start] = 1;
      while (queue.length) {
        const i = queue.pop();
        const cx = i % image.w;
        const cy = Math.floor(i / image.w);
        for (const [nx, ny] of [
          [cx - 1, cy],
          [cx + 1, cy],
          [cx, cy - 1],
          [cx, cy + 1],
        ]) {
          if (nx < 0 || ny < 0 || nx >= image.w || ny >= image.h) continue;
          const n = ny * image.w + nx;
          if (seen[n] || image.rgba[n * 4 + 3] === 0) continue;
          seen[n] = 1;
          queue.push(n);
        }
      }
    }
  return components;
};

const COATS = ['tabby', 'grey', 'black', 'white', ...COAT_IDS_A2];
const frames = new Map(buildFrames().map((f) => [f.key, f.image]));
const catKeys = () => {
  const out = [];
  for (const coat of COATS)
    for (const [anim, count] of Object.entries(ALL_COUNTS))
      for (let i = 0; i < count; i++) out.push(`cat/${coat}/${anim}_${i}`);
  return out;
};

describe('NN-A2.3 breed roster and animation matrix', () => {
  it('declares the 11-animation table and 8 new coat token maps', () => {
    expect(ANIMATIONS).toEqual(ALL_COUNTS);
    expect(Object.keys(ANIMATIONS)).toHaveLength(11);
    expect(COAT_IDS_A2).toEqual([
      'sakura',
      'calico',
      'siamese',
      'tuxedo',
      'ragdoll',
      'tortie',
      'cream_bobtail',
      'maneki_vip',
    ]);
    expect(NEW_ANIMS).toHaveLength(5);
    expect(
      Object.values(COATS_A2).every(
        (P) => typeof P.primary === 'string' && P.tailShape !== undefined,
      ),
    ).toBe(true);
  });

  it('covers exactly 540 keys across all 12 coats x 11 animations', () => {
    const expected = catKeys();
    expect(expected).toHaveLength(540);
    for (const key of expected) expect(frames.has(key), key).toBe(true);
    const actual = [...frames.keys()].filter((key) => /^cat\/[^/]+\/\w+_\d+$/.test(key));
    expect(actual).toHaveLength(540);
    expect(new Set(actual).size).toBe(540);
    expect(Object.entries(ALL_COUNTS).reduce((n, [, c]) => n + c, 0)).toBe(45);
  });

  it('keeps every cat frame inset and a single opaque silhouette', () => {
    for (const key of catKeys()) {
      const image = frames.get(key);
      expect([image.w, image.h], key).toEqual([32, 48]);
      let minX = 32;
      let maxX = -1;
      for (let y = 0; y < 48; y++)
        for (let x = 0; x < 32; x++)
          if (image.rgba[(y * 32 + x) * 4 + 3]) {
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
          }
      expect(minX, key).toBeGreaterThan(0);
      expect(maxX, key).toBeLessThan(31);
      expect(opaqueComponents(image), key).toBe(1);
    }
  });

  it('makes every consecutive frame distinct, including the loop seam', () => {
    const hex = (image) => Buffer.from(image.rgba).toString('hex');
    const groups = new Map();
    for (const key of catKeys()) {
      const match = /^(cat\/[^/]+)\/(\w+)_(\d+)$/.exec(key);
      const group = `${match[1]}/${match[2]}`;
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push([Number(match[3]), frames.get(key)]);
    }
    expect(groups.size).toBe(12 * 11);
    for (const [group, list] of groups) {
      list.sort((a, b) => a[0] - b[0]);
      expect(
        list.map(([i]) => i),
        group,
      ).toEqual(Array.from({ length: list.length }, (_, i) => i));
      for (let i = 1; i < list.length; i++)
        expect(hex(list[i][1]), `${group} frame ${i}`).not.toBe(hex(list[i - 1][1]));
      // The loop seam (last -> 0) is not checked by validate.mjs:170-213.
      expect(hex(list[list.length - 1][1]), `${group} loop seam`).not.toBe(hex(list[0][1]));
    }
  });

  it('appends A2.3 frames strictly after the frozen 308-frame base', () => {
    expect(FRAMES).toHaveLength(753);
    expect(FRAMES.slice(308).filter((f) => f.category === 'cat')).toHaveLength(432);
    expect(FRAMES.slice(308).filter((f) => f.key.startsWith('expr/'))).toHaveLength(2);
    expect(FRAMES.slice(308).filter((f) => f.category === 'catAccessory')).toHaveLength(11);
    for (const def of FRAMES.slice(308)) {
      const page = CATEGORIES[def.category].page;
      expect(frames.has(def.key) && ['cats-0'].includes(page), def.key).toBe(true);
    }
  });

  it('ships 6 expressions, 12 customer accessories and 3 uniform tiers', () => {
    expect(a2AccessoryFrames().map((f) => f.key)).toEqual(
      A2_ACCESSORY_IDS.map((id) => `acc/${id}`),
    );
    expect(A2_ACCESSORY_IDS).toHaveLength(11); // 9 customer + 2 new uniforms
    // The card counts accessories across both tiers: A1 ships bow/scarf/bell
    // plus the apron; A2.3 adds 9 customer pieces and 2 uniform upgrades.
    const customer = [
      'bow',
      'scarf',
      'bell',
      ...A2_ACCESSORY_IDS.filter((id) => !id.startsWith('uniform_')),
    ];
    const uniforms = ['apron', ...A2_ACCESSORY_IDS.filter((id) => id.startsWith('uniform_'))];
    expect(customer).toHaveLength(12);
    expect(uniforms).toHaveLength(3);
    for (const id of [...customer, ...uniforms])
      expect(
        FRAMES.some((f) => f.key === `acc/${id}`),
        `acc/${id}`,
      ).toBe(true);
    expect(A2_ACCESSORY_IDS).toContain('uniform_happi');
    expect(A2_ACCESSORY_IDS).toContain('uniform_master');
    expect(a2CatFrames()).toHaveLength(432);
    for (const id of ['love', 'surprised'])
      expect(FRAMES.some((f) => f.key === `expr/${id}`)).toBe(true);
  });
});
