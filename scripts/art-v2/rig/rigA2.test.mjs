// @vitest-environment node
// NN-A2.3 rig contract: 12-coat x 11-animation matrix, frame distinctness
// (loop seam included), trim/silhouette and face box. Pixels-only until NN-G5.
import { describe, expect, it } from 'vitest';
import { ANIMATIONS, FRAMES, CATEGORIES } from '../manifest.mjs';
import { buildFrames } from '../build.mjs';
import { COATS_A2, COAT_IDS_A2 } from './coatsA2.mjs';
import { NEW_ANIMS, ALL_COUNTS, a2CatFrames, buildA2CatFrame } from './animsA2.mjs';
import { A2_ACCESSORY_IDS, a2AccessoryFrames } from './accessoriesA2.mjs';
import { CanvasV2, PALETTE_V2 } from '../canvas.mjs';
import { PALETTE_MAP, headX } from './layers.mjs';
import { compositePixel } from '../contact-sheet.mjs';

const hexAt = (image, x, y) => {
  const i = (y * image.w + x) * 4;
  const h = (v) => v.toString(16).padStart(2, '0');
  return `#${h(image.rgba[i])}${h(image.rgba[i + 1])}${h(image.rgba[i + 2])}`;
};

/** Bounding box of non-transparent pixels (outline included). */
const opaqueBox = (image) => {
  const box = { minX: image.w, maxX: -1, minY: image.h, maxY: -1 };
  for (let y = 0; y < image.h; y++)
    for (let x = 0; x < image.w; x++)
      if (image.rgba[(y * image.w + x) * 4 + 3]) {
        box.minX = Math.min(box.minX, x);
        box.maxX = Math.max(box.maxX, x);
        box.minY = Math.min(box.minY, y);
        box.maxY = Math.max(box.maxY, y);
      }
  return box;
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
        const ns = [
          [cx - 1, cy],
          [cx + 1, cy],
          [cx, cy - 1],
          [cx, cy + 1],
        ];
        for (const [nx, ny] of ns) {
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
    expect(COAT_IDS_A2.join(',')).toBe(
      'sakura,calico,siamese,tuxedo,ragdoll,tortie,cream_bobtail,maneki_vip',
    );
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
      const { minX, maxX } = opaqueBox(image);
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
      const ids = list.map(([i]) => i);
      expect(ids, group).toEqual(Array.from({ length: list.length }, (_, i) => i));
      for (let i = 1; i < list.length; i++)
        expect(hex(list[i][1]), `${group} frame ${i}`).not.toBe(hex(list[i - 1][1]));
      // The loop seam (last -> 0) is not checked by validate.mjs:170-213.
      expect(hex(list[list.length - 1][1]), `${group} loop seam`).not.toBe(hex(list[0][1]));
    }
  });

  it('appends A2.3 frames strictly after the frozen 308-frame base', () => {
    expect(FRAMES).toHaveLength(855); // NN-A2.5 +12 rows on merged 843 base
    expect(FRAMES.slice(308).filter((f) => f.category === 'cat')).toHaveLength(432);
    expect(FRAMES.slice(308).filter((f) => f.key.startsWith('expr/'))).toHaveLength(2);
    expect(FRAMES.slice(308).filter((f) => f.category === 'catAccessory')).toHaveLength(11);
    for (const def of FRAMES.slice(308, 308 + 445)) {
      const page = CATEGORIES[def.category].page;
      expect(frames.has(def.key) && ['cats-0'].includes(page), def.key).toBe(true);
    }
  });

  it('ships 6 expressions, 12 customer accessories and 3 uniform tiers', () => {
    expect(a2AccessoryFrames().map((f) => f.key)).toEqual(
      A2_ACCESSORY_IDS.map((id) => `acc/${id}`),
    );
    expect(A2_ACCESSORY_IDS).toHaveLength(11); // 9 customer + 2 new uniforms
    // A1 ships bow/scarf/bell plus the apron; A2.3 adds 9 customer pieces and
    // 2 uniform upgrades, so the card's 12 customer + 3 uniform tally holds.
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
  const pal = (coat) => COATS_A2[coat] ?? PALETTE_MAP[coat];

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

  /** Face anchor of a pose: where its expression box sits. */
  const anchorOf = (anim, frame) => {
    const k = Math.min(frame, 2);
    if (anim === 'nap') return { hx: 16, hy: 29 };
    if (anim === 'pet') return { hx: 14 + k, hy: 17 - k };
    if (anim === 'walk') return { hx: headX('walk', frame), hy: 15 };
    if (anim === 'slurp') return { hx: 16, hy: 16 + (frame % 2) };
    return { hx: 16, hy: 14 };
  };

  // Front-facing poses -> nose cell [row, column]. The nose is one cell at
  // (hx, hy + 10) and must stay the only nose on the sprite.
  const FRONT = {
    idle: [24, 16],
    sit: [24, 16],
    slurp: [26, 16],
    happy: [24, 16],
    sleepy: [24, 16],
    wave: [24, 16],
    cook: [24, 16],
    carry: [24, 16],
    pet: [27, 14],
    nap: [39, 16],
  };

  it('draws one nose per face and a distinct slurp expression', () => {
    for (const coat of allCoats) {
      const P = pal(coat);
      const nose = PALETTE_V2[P.nose];
      const shared = [
        'eye',
        'highlight',
        'blush',
        'dark',
        'muzzle',
        'gold',
        'primary',
        'secondary',
        'accent',
        'sock',
      ];
      const uniqueNose = !shared.some((k) => P[k] === P.nose);
      for (let f = 0; f < ALL_COUNTS.walk; f++) {
        const { hx, hy } = anchorOf('walk', f);
        const walk = buildA2CatFrame(coat, 'walk', f);
        // One profile nose on the leading side of the swaying head, and no
        // second front-facing nose at the head anchor.
        expect(hexAt(walk, hx - 10, hy + 8), `${coat} walk_${f} nose`).toBe(nose);
        expect(hexAt(walk, hx, hy + 10), `${coat} walk_${f} front nose`).not.toBe(nose);
      }
      expect(hexAt(buildA2CatFrame(coat, 'slurp', 1), 14, 29), `${coat} slurp mouth`).toBe(
        PALETTE_V2[P.dark],
      );
      for (const [anim, [noseY, noseX]] of Object.entries(FRONT)) {
        const image = buildA2CatFrame(coat, anim, 0);
        expect(hexAt(image, noseX, noseY), `${coat}/${anim} nose cell`).toBe(nose);
        // When the nose token doubles as blush/dark/accent (black, sakura,
        // siamese, maneki_vip) the expression itself paints 1-px dots of that
        // colour on the face, so the stray-nose probe needs a unique nose.
        if (!uniqueNose) continue;
        // A second front-facing nose would be a lone 1-px cell at another
        // head-anchor muzzle row (a head height off the real muzzle).
        for (const y of [noseY - 10, noseY - 4, noseY + 4]) {
          if (y < 1 || y >= image.h) continue;
          for (let x = 1; x < image.w - 1; x++) {
            if (hexAt(image, x, y) !== nose) continue;
            const n = [
              hexAt(image, x - 1, y),
              hexAt(image, x + 1, y),
              hexAt(image, x, y - 1),
              hexAt(image, x, y + 1),
            ];
            expect(
              n.every((h) => h !== nose),
              `${coat}/${anim} stray nose at ${x},${y}`,
            ).toBe(false);
          }
        }
      }
    }
  });

  /** Closed-eye poses: one lid row (hy+7) and nothing else on the block. */
  const CLOSED = [
    ['idle', 2],
    ...['sleepy', 'nap'].flatMap((a) => Array.from({ length: ALL_COUNTS[a] }, (_, f) => [a, f])),
  ];

  it('closes the eye block on every blink, sleepy and nap frame', () => {
    // A closed lid paints only row hy+7; base's half-blink left a 3x4 open eye
    // with a fur stripe through it. Assert both eyes for all 12 coats.
    for (const coat of allCoats) {
      const P = pal(coat);
      for (const [anim, frame] of CLOSED) {
        const { hx, hy } = anchorOf(anim, frame);
        const image = buildA2CatFrame(coat, anim, frame);
        const rows = new Set(eyeBlock(image, hx, hy, P.eye).map(([, , dy]) => dy));
        expect(rows, `${coat} ${anim}_${frame} lid rows`).toEqual(new Set([7]));
        // black's eye token IS its highlight (both brothGold).
        if (P.eye !== P.highlight)
          expect(eyeBlock(image, hx, hy, P.highlight), `${coat} ${anim}_${frame} hl`).toEqual([]);
      }
      // The open idle frame keeps two full eye blocks (18 for black, whose
      // highlight cells are eye-coloured); the lid checks are not vacuous.
      const idle = buildA2CatFrame(coat, 'idle', 0);
      expect(eyeBlock(idle, 16, 14, P.eye), `${coat} idle eye`).toHaveLength(
        P.eye === P.highlight ? 18 : 16,
      );
    }
  });

  it('never lets a breed marking land inside the expression box', () => {
    // `coatSignature` carves the face box (eyes + muzzle + mouth + blush) out
    // of every patch: a marking-only colour inside the eye block means a
    // patch leaked onto the face before the expression painted.
    for (const coat of COAT_IDS_A2) {
      const P = COATS_A2[coat];
      const expr = new Set([P.eye, P.highlight, P.primary, P.secondary].map((k) => PALETTE_V2[k]));
      const markOnly = [P.accent, P.sock].map((k) => PALETTE_V2[k]).filter((hex) => !expr.has(hex));
      for (const [anim, count] of Object.entries(ALL_COUNTS)) {
        for (let frame = 0; frame < count; frame++) {
          const { hx, hy } = anchorOf(anim, frame);
          const image = buildA2CatFrame(coat, anim, frame);
          for (let y = hy + 6; y <= hy + 9; y++)
            for (const bx of [hx - 5, hx + 3])
              for (let x = bx; x < bx + 3; x++)
                expect(
                  !markOnly.includes(hexAt(image, x, y)),
                  `${coat} ${anim}_${frame} marking in eye block at ${x},${y}`,
                ).toBe(true);
        }
      }
    }
  });

  it('renders each new pose silhouette across all 12 coats', () => {
    for (const coat of allCoats) {
      const P = pal(coat);
      const box = (anim, frame = 0) => opaqueBox(buildA2CatFrame(coat, anim, frame));
      // Nap is a low loaf: no standing torso above its ears, no leg columns.
      const nap = buildA2CatFrame(coat, 'nap', 0);
      const napBox = box('nap');
      expect(napBox.minY, `${coat} nap top`).toBeGreaterThanOrEqual(19);
      expect(napBox.maxY, `${coat} nap bottom`).toBeLessThanOrEqual(46);
      expect(napBox.maxX - napBox.minX, `${coat} nap width`).toBeLessThanOrEqual(25);
      expect(opaque(nap), `${coat} loaf lower than standing`).toBeLessThan(
        opaque(buildA2CatFrame(coat, 'wave', 0)) - 60,
      );
      // One face only: the nose on the loaf's muzzle row at x=16, and the
      // loaf's own fur (not the head patch) at x=6.
      expect(noseRows(nap, P.nose).get(39), `${coat} nap muzzle`).toContain(16);
      expect(hexAt(nap, 6, 41), `${coat} nap loaf fur`).toBe(PALETTE_V2[P.primary]);
      // Pet leans the head left across its 3 frames: eyes/nose follow the anchor.
      for (const frame of [0, 1, 2]) {
        const { hx, hy } = anchorOf('pet', frame);
        const pet = buildA2CatFrame(coat, 'pet', frame);
        expect(hexAt(pet, hx - 6, hy + 6), `${coat} pet_${frame} L eye`).toBe(PALETTE_V2[P.eye]);
        expect(hexAt(pet, hx + 4, hy + 6), `${coat} pet_${frame} R eye`).toBe(PALETTE_V2[P.eye]);
        expect(hexAt(pet, hx, hy + 10), `${coat} pet_${frame} nose`).toBe(PALETTE_V2[P.nose]);
      }
      expect(box('pet').minY, `${coat} pet top`).toBeGreaterThanOrEqual(7);
      // The wave paw reaches past the narrow body on either side.
      expect(box('wave', 0).maxX, `${coat} wave right paw`).toBeGreaterThanOrEqual(28);
      expect(box('wave', 1).minX, `${coat} wave left paw`).toBeLessThanOrEqual(1);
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
      expect(hexAt(carry, 8, 35), `${coat} carry L paw`).toBe(PALETTE_V2[P.primary]);
      expect(hexAt(carry, 20, 35), `${coat} carry R paw`).toBe(PALETTE_V2[P.secondary]);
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
