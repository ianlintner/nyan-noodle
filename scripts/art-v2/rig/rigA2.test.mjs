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
import { NEW_ANIMS, ALL_COUNTS, a2CatFrames, buildA2CatFrame } from './animsA2.mjs';
import { A2_ACCESSORY_IDS, a2AccessoryFrames } from './accessoriesA2.mjs';
import { CanvasV2, PALETTE_V2 } from '../canvas.mjs';
import { PALETTE_MAP } from './layers.mjs';
import { compositePixel } from '../contact-sheet.mjs';

const hexAt = (image, x, y) => {
  const i = (y * image.w + x) * 4;
  return `#${[image.rgba[i], image.rgba[i + 1], image.rgba[i + 2]]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`;
};

/** Bounding box of non-transparent pixels (outline included). */
const opaqueBox = (image) => {
  let minX = image.w,
    maxX = -1,
    minY = image.h,
    maxY = -1;
  for (let y = 0; y < image.h; y++)
    for (let x = 0; x < image.w; x++)
      if (image.rgba[(y * image.w + x) * 4 + 3]) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
  return { minX, maxX, minY, maxY };
};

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

describe('NN-A2.3 pose composition and sheet alpha', () => {
  const allCoats = [...Object.keys(PALETTE_MAP), ...COAT_IDS_A2];

  /** Eye-token pixels in the two 3x3 eye blocks, tagged with their row offset. */
  const eyeBlock = (image, hx, hy, token) => {
    const out = [];
    for (const bx of [hx - 5, hx + 3])
      for (let y = hy + 6; y < hy + 9; y++)
        for (let x = bx; x < bx + 3; x++)
          if (hexAt(image, x, y) === PALETTE_V2[token]) out.push([x, y, y - hy]);
    return out;
  };

  /** Rows carrying the nose token, with the matching columns. */
  const noseRows = (image, token) => {
    const hex = PALETTE_V2[token];
    const rows = new Map();
    for (let y = 0; y < image.h; y++)
      for (let x = 0; x < image.w; x++)
        if (hexAt(image, x, y) === hex) rows.set(y, [...(rows.get(y) ?? []), x]);
    return rows;
  };

  const opaque = (image) => image.rgba.reduce((n, v, i) => n + (i % 4 === 3 && v ? 1 : 0), 0);

  // Front-facing poses: [anim, nose row, nose column]. The nose is one cell at
  // (hx, hy + 10); a pose painted over a standing head used to leave a second
  // muzzle-width nose row higher up.
  const FRONT = [
    ['idle', 24, 16],
    ['sit', 24, 16],
    ['slurp', 26, 16],
    ['happy', 24, 16],
    ['sleepy', 24, 16],
    ['wave', 24, 16],
    ['cook', 24, 16],
    ['carry', 24, 16],
    ['pet', 27, 14],
    ['nap', 39, 16],
  ];

  it('draws one nose per face and a distinct slurp expression', () => {
    for (const coat of allCoats) {
      const P = COATS_A2[coat] ?? PALETTE_MAP[coat];
      const walk = buildA2CatFrame(coat, 'walk', 0);
      // One profile nose on the leading side; no second front-facing nose.
      expect(hexAt(walk, 5, 24), `${coat} walk profile nose`).toBe(PALETTE_V2[P.nose]);
      expect(hexAt(walk, 16, 25), `${coat} walk front nose`).not.toBe(PALETTE_V2[P.nose]);
      const slurp = buildA2CatFrame(coat, 'slurp', 1);
      expect(hexAt(slurp, 14, 29), `${coat} slurp mouth`).toBe(PALETTE_V2[P.dark]);
    }
  });

  it('draws exactly one front nose per pose across all 12 coats', () => {
    for (const coat of allCoats) {
      const P = COATS_A2[coat] ?? PALETTE_MAP[coat];
      // Black's gold nose token doubles as its whisker gold and sakura's dark
      // nose is also its mouth, so the width probe runs on unique noses only.
      const uniqueNose = P.nose !== P.dark && coat !== 'black';
      for (const [anim, noseY, noseX] of FRONT) {
        const image = buildA2CatFrame(coat, anim, 0);
        const rows = noseRows(image, P.nose);
        expect(rows.get(noseY) ?? [], `${coat}/${anim} nose row`).toContain(noseX);
        if (!uniqueNose) continue;
        for (const [y, xs] of rows) {
          if (y === noseY) continue;
          const face = y >= 18 && y <= 30;
          expect(xs.length, `${coat}/${anim} stray nose band y=${y}`).toBeLessThanOrEqual(
            face ? 4 : 8,
          );
        }
      }
    }
  });

  it('closes the eye block on every blink, sleepy and nap frame', () => {
    // A closed lid paints only row hy+7; the old half-blink left a 3x4 open
    // eye with a fur stripe through it. Assert the whole block, both eyes.
    for (const coat of COAT_IDS_A2) {
      const P = COATS_A2[coat];
      const closed = [
        ['idle', 2, 14],
        ['sleepy', 0, 14],
        ['sleepy', 3, 14],
        ['nap', 0, 29],
      ];
      for (const [anim, frame, hy] of closed) {
        const image = buildA2CatFrame(coat, anim, frame);
        const rows = new Set(eyeBlock(image, 16, hy, P.eye).map(([, , dy]) => dy));
        expect(rows, `${coat} ${anim}_${frame} lid rows`).toEqual(new Set([7]));
        expect(eyeBlock(image, 16, hy, P.highlight), `${coat} ${anim}_${frame} hl`).toEqual([]);
      }
      // The open idle frame still has two full eye blocks, so the closed-lid
      // assertions above are not vacuous.
      const idle = buildA2CatFrame(coat, 'idle', 0);
      expect(eyeBlock(idle, 16, 14, P.eye), `${coat} idle eye`).toHaveLength(16);
    }
  });

  it('renders each new pose silhouette across all 12 coats', () => {
    for (const coat of allCoats) {
      const P = COATS_A2[coat] ?? PALETTE_MAP[coat];
      // Nap is a low loaf: no standing torso above its ears, no leg columns,
      // far fewer pixels than the standing wave pose.
      const nap = buildA2CatFrame(coat, 'nap', 0);
      const napBox = opaqueBox(nap);
      expect(napBox.minY, `${coat} nap top`).toBeGreaterThanOrEqual(19);
      expect(napBox.maxY, `${coat} nap bottom`).toBeLessThanOrEqual(46);
      expect(napBox.maxX - napBox.minX, `${coat} nap width`).toBeLessThanOrEqual(25);
      expect(opaque(nap), `${coat} loaf is lower than standing`).toBeLessThan(
        opaque(buildA2CatFrame(coat, 'wave', 0)) - 60,
      );
      // One face only: the loaf's muzzle row carries the nose at x=16, and the
      // loaf's own fur (not the head patch) shows at x=6.
      expect(noseRows(nap, P.nose).get(39), `${coat} nap muzzle`).toContain(16);
      expect(hexAt(nap, 6, 41), `${coat} nap loaf fur`).toBe(PALETTE_V2[P.primary]);
      // Crouched pet has a lowered head (ears at y=7) and no standing legs.
      expect(
        opaqueBox(buildA2CatFrame(coat, 'pet', 0)).minY,
        `${coat} pet top`,
      ).toBeGreaterThanOrEqual(7);
      // The wave paw reaches past the narrow body on either side.
      expect(
        opaqueBox(buildA2CatFrame(coat, 'wave', 0)).maxX,
        `${coat} wave right paw`,
      ).toBeGreaterThanOrEqual(28);
      expect(
        opaqueBox(buildA2CatFrame(coat, 'wave', 1)).minX,
        `${coat} wave left paw`,
      ).toBeLessThanOrEqual(1);
      // Cook grips the ladle shaft outside the body; the counter stops left of
      // x=16 instead of running across the whole sprite.
      const cook = buildA2CatFrame(coat, 'cook', 0);
      expect(hexAt(cook, 24, 18), `${coat} cook grip`).toBe(PALETTE_V2[P.blush]);
      const counter = [...Array(32).keys()].filter(
        (x) => hexAt(cook, x, 43) === PALETTE_V2.woodMid,
      );
      expect(Math.max(...counter), `${coat} cook counter`).toBeLessThan(16);
      // Carry: bowl in front, paws on both sides, stride paw outside the body.
      const carry = buildA2CatFrame(coat, 'carry', 0);
      expect(hexAt(carry, 8, 35), `${coat} carry left paw`).toBe(PALETTE_V2[P.primary]);
      expect(hexAt(carry, 20, 35), `${coat} carry right paw`).toBe(PALETTE_V2[P.secondary]);
      expect(hexAt(carry, 5, 41), `${coat} carry stride paw`).toBe(PALETTE_V2[P.secondary]);
    }
  });

  it('alpha-composites partial pixels onto the sheet ground, matching CanvasV2.blit', () => {
    const src = new Uint8Array([200, 100, 50, 128]);
    const ground = new Uint8Array([20, 40, 60, 255]);
    const expected = new CanvasV2(1, 1, new Uint8Array([20, 40, 60, 255]));
    expected.blit({ w: 1, h: 1, rgba: src }, 0, 0);
    compositePixel(ground, 0, src, 0);
    expect([...ground]).toEqual([...expected.rgba]);
    // Opaque pixels replace the ground; zero-alpha pixels leave it untouched.
    compositePixel(ground, 0, new Uint8Array([1, 2, 3, 255]), 0);
    expect([...ground]).toEqual([1, 2, 3, 255]);
    compositePixel(ground, 0, new Uint8Array([9, 9, 9, 0]), 0);
    expect([...ground]).toEqual([1, 2, 3, 255]);
    // Non-opaque ground: same formula as blit, including alpha accumulation.
    const transparent = [10, 20, 30, 40];
    const dst = new CanvasV2(1, 1, new Uint8Array([...transparent]));
    dst.blit({ w: 1, h: 1, rgba: src }, 0, 0);
    const srcGround = new Uint8Array([...transparent]);
    compositePixel(srcGround, 0, src, 0);
    expect([...srcGround]).toEqual([...dst.rgba]);
  });
});
