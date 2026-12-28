// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { FRAMES } from '../manifest.mjs';
// prettier-ignore
import { A1_BASE_PORTRAIT_IDS, A1_BASE_INGREDIENT_IDS, A1_BASE_STAMP_IDS, A1_BASE_TOPPING_IDS, A2_PORTRAIT_IDS, A2_KEEPSAKE_IDS, A2_BOWL_IDS, A2_TOPPING_IDS, A2_INGREDIENT_IDS, A2_ICON_IDS, A2_SLICE_IDS, A2_STAMP_IDS, buildA2Frames4 } from '../manifestA2.mjs';
import { buildAllManifestFrames } from '../frames.mjs';
import { loadPaletteV2 } from '../palette.mjs';
import { outlineShare } from '../outline.mjs';
import { PORTRAIT_A2_SPECS, clippedEdgePixels, portraitA2Frames } from '../rig/portraitsA2.mjs';
import { CanvasV2 } from '../canvas.mjs';
import { uiA2Frames, ICON_IDS, SLICE_IDS, STAMP_IDS } from './uiA2.mjs';
import { KEEPSAKE_IDS } from './keepsakes.mjs';
import { BOWL_IDS, TOPPING_IDS, INGREDIENT_IDS } from './foodA2.mjs';
// prettier-ignore

const sha = (rgba) => createHash('sha256').update(rgba).digest('hex');
const frames = new Map(buildAllManifestFrames().map((f) => [f.key, f.image]));
const paletteTokens = loadPaletteV2();
const hasTokenColor = (image, token) => {
  const want = paletteTokens[token]
    .slice(1)
    .match(/../g)
    .map((h) => parseInt(h, 16));
  return Array.from(image.rgba).some((_, i) => want.every((v, k) => image.rgba[i + k] === v));
};
const palette = new Set(Object.values(paletteTokens).map((hex) => hex.toLowerCase()));

// Every frame key NN-A2.4 is responsible for, derived from the shared tables.
// `outlined` is the subset whose category mandates an ink perimeter.
const NEW_KEYS = () => {
  const bubble = (id) => [`portrait/bubble_${id}`, `portrait/bust_${id}`];
  const bowls = (id) => [`food/bowl_${id}_counter`, `food/bowl_${id}_table`];
  const all = [
    ...A2_PORTRAIT_IDS.flatMap(bubble),
    ...KEEPSAKES.map((id) => `icon/keepsake_${id}`),
    ...A2_INGREDIENT_IDS.map((id) => `icon/ing_${id}`),
    ...A2_TOPPING_IDS.map((id) => `food/top_${id}`),
    ...A2_BOWL_IDS.flatMap(bowls),
    ...A2_ICON_IDS.map((id) => `icon/${id}`),
    ...A2_SLICE_IDS.map((id) => `ui/${id}`),
    ...A2_STAMP_IDS.map((id) => `ui/stamp_${id}`),
  ];
  const outlined = all.filter((k) => !k.startsWith('ui/'));
  return { all, outlined };
};
const hexOf = (p) => '#' + [p[0], p[1], p[2]].map((v) => v.toString(16).padStart(2, '0')).join('');

// Largest 8-connected component + component count of one palette token in an image.
const tokenComponents = (image, token) => {
  const c = CanvasV2.from(image);
  const want = paletteTokens[token].toLowerCase();
  const pts = [];
  for (let y = 0; y < c.h; y++)
    for (let x = 0; x < c.w; x++) {
      const p = c.at(x, y);
      if (p[3] !== 0 && hexOf(p) === want) pts.push([x, y]);
    }
  const set = new Set(pts.map(([x, y]) => `${x},${y}`));
  const seen = new Set();
  let comps = 0;
  let largest = 0;
  for (const [x, y] of pts) {
    if (seen.has(`${x},${y}`)) continue;
    comps++;
    const q = [[x, y]];
    seen.add(`${x},${y}`);
    let size = 0;
    while (q.length) {
      const [ax, ay] = q.pop();
      size++;
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) {
          const nk = `${ax + dx},${ay + dy}`;
          if (set.has(nk) && !seen.has(nk)) {
            seen.add(nk);
            q.push([ax + dx, ay + dy]);
          }
        }
    }
    largest = Math.max(largest, size);
  }
  return { comps, largest };
};

// Render every portrait twice: as authored, and with the prop suppressed, so
// tests can assert props never touch protected regions (ears / eyes).
const WITH_AND_WITHOUT_PROP = () => {
  const snap = () => new Map(portraitA2Frames().map((f) => [f.key, f.image]));
  const withProp = snap();
  const saved = PORTRAIT_A2_SPECS.map((s) => s[7]);
  for (const s of PORTRAIT_A2_SPECS) s[7] = 'none';
  const without = snap();
  PORTRAIT_A2_SPECS.forEach((s, i) => (s[7] = saved[i]));
  return { withProp, without };
};

// The only hand-authored expectations here are the roster contract itself:
// every new id comes from the manifest tables, which the pixel builders import
// too (and assert against at module load), so drift cannot hide behind a copy.
const ALBUM_IDS = [...A1_BASE_PORTRAIT_IDS, ...A2_PORTRAIT_IDS].sort();
const INGREDIENTS = [...A1_BASE_INGREDIENT_IDS, ...A2_INGREDIENT_IDS].sort();
const KEEPSAKES = A2_KEEPSAKE_IDS;
const ALL_TOPPINGS = [...A1_BASE_TOPPING_IDS, ...A2_TOPPING_IDS];

// Independent expectations transcribed from the card / stylebook, NOT from
// manifestA2.mjs: a coordinated rename in the manifest and builders must fail.
// prettier-ignore
const CARD_PORTRAITS = ['calico','siamese','ginger','tuxedo','ragdoll','tortie','scottish_fold','cow_cat','cream_bobtail','sakura','koi_calico','lucky_bobtail','blossom_munchkin','lofi_maine_coon','hearth_persian','lantern_lynx','sir_pounce','capt_saba','idol_mikan','mayor_whiskerton','kitsune_cat','master_kuro'];
// prettier-ignore
const CARD_ALBUM_BASE = ['tabby', 'grey', 'black', 'white'];
// prettier-ignore
const CARD_KEEPSAKES = ['bell','flour_scoop','whistle','petal_jar','sketchbook','chopstick_rest','origami_lantern','tea_whisk','bookmark','coaster','omamori','yarn_ball'];
// prettier-ignore
const CARD_INGREDIENTS = ['noodles','broth_shoyu','broth_miso','broth_yuzu','broth_tonkotsu','pork','egg','fish','chili','scallion','menma','corn','yuzu','butter','chashu','nori'];
// prettier-ignore
const CARD_TOPPINGS = ['chashu','egg','nori','scallion','menma','corn','chili','yuzu','naruto'];
// prettier-ignore
const CARD_ICONS = ['hammer','padlock','gift_box','rain','sakura_wind','lantern_fest','trait_easygoing','trait_picky','trait_impatient','trait_generous','trait_nightowl','trait_spicelover','pip_on','pip_off'];
// prettier-ignore
const CARD_SLICES = ['btn_wood', 'slot_dish'];
// prettier-ignore
const CARD_STAMPS = ['new_regular', 'five_star', 'festival'];
// prettier-ignore
const CARD_BOWLS = ['yuzu_shio', 'spicy'];

describe('NN-A2.4 food and UI', () => {
  it('keeps one id table shared by manifest, pixels and tests', () => {
    const pairs = [
      [A2_PORTRAIT_IDS, CARD_PORTRAITS],
      [A1_BASE_PORTRAIT_IDS, CARD_ALBUM_BASE],
      [A2_KEEPSAKE_IDS, CARD_KEEPSAKES],
      [[...A1_BASE_INGREDIENT_IDS, ...A2_INGREDIENT_IDS].sort(), [...CARD_INGREDIENTS].sort()],
      [[...A1_BASE_TOPPING_IDS, ...A2_TOPPING_IDS], CARD_TOPPINGS],
      [A2_ICON_IDS, CARD_ICONS],
      [A2_SLICE_IDS, CARD_SLICES],
      [A2_STAMP_IDS, CARD_STAMPS],
      [A2_BOWL_IDS, CARD_BOWLS],
      [PORTRAIT_A2_SPECS.map((spec) => spec[0]), A2_PORTRAIT_IDS],
      [KEEPSAKE_IDS, A2_KEEPSAKE_IDS],
      [BOWL_IDS, A2_BOWL_IDS],
      [TOPPING_IDS, A2_TOPPING_IDS],
      [INGREDIENT_IDS, A2_INGREDIENT_IDS],
      [ICON_IDS, A2_ICON_IDS],
      [SLICE_IDS, A2_SLICE_IDS],
      [STAMP_IDS, A2_STAMP_IDS],
    ];
    for (const [actual, expected] of pairs) expect(actual).toEqual(expected);
    // End-to-end: every manifest row built by A2.4 has a pixel builder, and
    // no builder emits a frame the manifest does not declare.
    const manifestKeys = buildA2Frames4()
      .map((f) => f.key)
      .sort();
    const built = NEW_KEYS().all.sort();
    expect(built).toEqual(manifestKeys);
    expect(built).toHaveLength(90);
  });

  it('maps all 24 Album cats and 5 sim coats to 26 distinct bubble/bust pairs', () => {
    expect(ALBUM_IDS).toHaveLength(26);
    for (const id of ALBUM_IDS) {
      const bubble = frames.get(`portrait/bubble_${id}`);
      const bust = frames.get(`portrait/bust_${id}`);
      expect(bubble, `portrait/bubble_${id}`).toBeDefined();
      expect(bust, `portrait/bust_${id}`).toBeDefined();
      expect([bubble.w, bubble.h]).toEqual([24, 24]);
      expect([bust.w, bust.h]).toEqual([48, 48]);
      const nonEmpty = (im) => im.rgba.some((v, i) => i % 4 === 3 && v !== 0);
      expect(nonEmpty(bubble), id).toBe(true);
      expect(nonEmpty(bust), id).toBe(true);
    }
    // Different breeds must never share pixels with each other, in either size.
    const bubbleHashes = ALBUM_IDS.map((id) => sha(frames.get(`portrait/bubble_${id}`).rgba));
    const bustHashes = ALBUM_IDS.map((id) => sha(frames.get(`portrait/bust_${id}`).rgba));
    expect(new Set(bubbleHashes).size).toBe(26);
    expect(new Set(bustHashes).size).toBe(26);
    // The built roster is exactly the ids declared by the manifest tables.
    const expected = ALBUM_IDS.flatMap((id) => [
      `portrait/bubble_${id}`,
      `portrait/bust_${id}`,
    ]).sort();
    const built = FRAMES.filter((f) => f.key.startsWith('portrait/'))
      .map((f) => f.key)
      .sort();
    expect(built).toEqual(expected);
  });

  it('covers all 14 stylebook ingredients plus frozen chashu and nori', () => {
    for (const id of INGREDIENTS) {
      const image = frames.get(`icon/ing_${id}`);
      expect(image, `icon/ing_${id}`).toBeDefined();
      expect([image.w, image.h]).toEqual([32, 32]);
    }
    expect(FRAMES.filter((f) => f.key.startsWith('icon/ing_')).map((f) => f.key)).toHaveLength(16);
  });

  it('renders 12 non-empty keepsakes within 16x16', () => {
    expect(KEEPSAKES).toHaveLength(12);
    for (const id of KEEPSAKES) {
      const image = frames.get(`icon/keepsake_${id}`);
      expect(image, `icon/keepsake_${id}`).toBeDefined();
      expect([image.w, image.h]).toEqual([16, 16]);
      const pixels = image.rgba.filter((_, i) => i % 4 === 3 && _ !== 0).length;
      expect(pixels, id).toBeGreaterThan(30);
    }
  });

  it('declares every topping, bowl, icon, slice and stamp from the shared tables', () => {
    for (const id of ALL_TOPPINGS) expect(frames.get(`food/top_${id}`)).toBeDefined();
    for (const id of A2_BOWL_IDS) {
      expect(frames.get(`food/bowl_${id}_counter`)).toBeDefined();
      expect(frames.get(`food/bowl_${id}_table`)).toBeDefined();
    }
    // Merged base has 19 non-ingredient/non-keepsake icons (NN-FIX's extra
    // icon) + 14 new = 33; the card's literal 32 assumed the 18-icon base.
    expect(
      FRAMES.filter(
        (f) => f.key.startsWith('icon/') && !f.key.includes('ing_') && !f.key.includes('keepsake_'),
      ),
    ).toHaveLength(33);
    expect(
      FRAMES.filter(
        (f) =>
          A2_SLICE_IDS.includes(f.key.slice('ui/'.length)) &&
          f.key.startsWith('ui/') &&
          !f.key.includes('stamp_'),
      ),
    ).toHaveLength(2);
    expect(
      FRAMES.filter((f) => f.key.startsWith('ui/stamp_'))
        .map((f) => f.key.slice('ui/stamp_'.length))
        .sort(),
    ).toEqual([...A1_BASE_STAMP_IDS, ...A2_STAMP_IDS].sort());
  });

  it('gives every new outlined frame a 1px ink perimeter', () => {
    const outlined = NEW_KEYS().outlined;
    for (const key of outlined) {
      const image = frames.get(key);
      expect(image, key).toBeDefined();
      // inkPerimeter/rim recolour every opaque perimeter pixel to ink.
      expect(outlineShare(image), key).toBe(1);
    }
    const defs = new Map(FRAMES.map((f) => [f.key, f]));
    for (const key of outlined)
      expect(['portrait', 'food', 'icon']).toContain(defs.get(key).category);
  });

  it('draws a true 1px perimeter with no second ink ring', () => {
    const built = [...portraitA2Frames(), ...uiA2Frames()];
    // Literal ink only: charcoalFur is a permitted outline colour but is also
    // a normal fur shade, so it must not count as a second border here.
    const inkHexes = new Set(['ink', 'outline'].map((t) => paletteTokens[t].toLowerCase()));
    const hex = (p) =>
      '#' + [p[0], p[1], p[2]].map((v) => v.toString(16).padStart(2, '0')).join('');
    for (const { key, image } of built) {
      if (!key.startsWith('portrait/') && !key.startsWith('icon/')) continue;
      const c = CanvasV2.from(image);
      const solid = (x, y) => c.at(x, y)[3] !== 0;
      const isInk = (x, y) => solid(x, y) && inkHexes.has(hex(c.at(x, y)));
      for (let y = 0; y < c.h; y++)
        for (let x = 0; x < c.w; x++) {
          if (!isInk(x, y)) continue;
          // A double ring would paint ink on the inward neighbour too.
          // Derive the interior from the single transparent-neighbour direction;
          // skip corners (two transparent sides are both legitimate edges).
          // prettier-ignore
          const outside = [[1,0],[-1,0],[0,1],[0,-1]].filter(([dx, dy]) => !solid(x + dx, y + dy));
          if (outside.length !== 1) continue;
          const [dx, dy] = outside[0];
          expect(!isInk(x - dx, y - dy), `${key} at ${x},${y}`).toBe(true);
        }
    }
  });

  it('never lets a prop paint over an eye pixel in either size', () => {
    // With and without the prop: every eye-block pixel must be identical, and
    // the prop must still change the frame. Catches notebooks/scarves on eyes.
    // prettier-ignore
    const eyeRects = (s) => s === 'bust' ? [[16, 21, 20, 27], [27, 32, 20, 27]] : [[9, 11, 10, 12], [14, 16, 10, 12]];
    const { withProp, without } = WITH_AND_WITHOUT_PROP();
    for (const spec of PORTRAIT_A2_SPECS.filter((r) => r[7] !== 'none')) {
      for (const size of ['bubble', 'bust']) {
        const key = `portrait/${size}_${spec[0]}`;
        const a = CanvasV2.from(withProp.get(key));
        const b = CanvasV2.from(without.get(key));
        for (const [x0, x1, y0, y1] of eyeRects(size))
          for (let y = y0; y < y1; y++)
            for (let x = x0; x < x1; x++)
              expect([x, y, ...a.at(x, y)], `${key} eye ${x},${y}`).toEqual([x, y, ...b.at(x, y)]);
        expect(withProp.get(key).rgba, `${key} prop effect`).not.toEqual(without.get(key).rgba);
      }
    }
  });

  it('keeps every topping spiral one connected stroke', () => {
    // The spiral token must be a single 8-connected component (>= 60 px) so
    // the rayu / peel / pink spiral never renders as scattered specks.
    for (const [key, token] of [
      ['food/top_chili', 'misoOrange'],
      ['food/top_yuzu', 'lanternYellow'],
      ['food/top_naruto', 'sakura'],
    ]) {
      const { comps, largest } = tokenComponents(frames.get(key), token);
      expect(comps, `${key} spiral components`).toBe(1);
      expect(largest, `${key} spiral px`).toBeGreaterThanOrEqual(60);
    }
  });

  it('never lets a prop crop an ear in either portrait size', () => {
    // Non-headwear props (monocle, mask, headphones, star pin, scarf, notebook)
    // must leave the ear band byte-identical: only headwear is allowed to sit
    // over the ear tops, by design. Catches "gold disc replaces the ear".
    const vip = ['sir_pounce', 'idol_mikan', 'kitsune_cat'];
    // Ear silhouette boxes: the rows that hold the ears only (above the eye
    // band), so a monocle ring hugging the eye never falls inside them.
    // prettier-ignore
    const earBands = (s) => s === 'bust' ? [[10, 18, 5, 12], [30, 38, 5, 12]] : [[4, 9, 4, 8], [15, 21, 4, 8]];
    const { withProp, without } = WITH_AND_WITHOUT_PROP();
    for (const id of vip) {
      for (const size of ['bubble', 'bust']) {
        const key = `portrait/${size}_${id}`;
        const a = CanvasV2.from(withProp.get(key));
        const b = CanvasV2.from(without.get(key));
        for (const [x0, x1, y0, y1] of earBands(size))
          for (let y = y0; y < y1; y++)
            for (let x = x0; x < x1; x++)
              expect([x, y, ...a.at(x, y)], `${key} ear ${x},${y}`).toEqual([x, y, ...b.at(x, y)]);
      }
      // The prop itself must still be present somewhere outside the ear band.
      if (id === 'sir_pounce')
        expect(hasTokenColor(withProp.get('portrait/bust_sir_pounce'), 'norenIndigo')).toBe(true);
    }
  });

  it('pins the VIP roster and cues against the stylebook text', () => {
    // Coordinated renames of manifest + test literal must still fail: the
    // stylebook is an external, hand-authored source of truth.
    const md = readFileSync(
      new URL('../../../docs/stylebook/chapters/01-game-design.md', import.meta.url),
      'utf8',
    );
    // prettier-ignore
    const cues = [['Sir Pounce-a-Lot', 'Monocle + Notebook'], ['Captain Saba', 'Rain Hat'], ['Idol Kitty Mikan', 'Star Pin + Scarf'], ['Mayor Whiskerton', 'Top Hat'], ['Master Kuro-sensei', 'Chef Coat']];
    for (const [name, cue] of cues) expect(md, `${name} / ${cue}`).toContain(`**${name}** |`);
    expect(md, 'Ragdoll + Monocle + Notebook').toContain('Ragdoll + Monocle + Notebook');
    // Rendered VIPs carry the signature cues: Pounce's gold monocle + indigo
    // notebook, Kuro's white chef hat / coat.
    const portrait = (k) => new Map(portraitA2Frames().map((f) => [f.key, f.image])).get(k);
    const pounce = portrait('portrait/bust_sir_pounce');
    expect(hasTokenColor(pounce, 'brothGold'), 'monocle gold').toBe(true);
    expect(hasTokenColor(pounce, 'norenIndigo'), 'notebook indigo').toBe(true);
    expect(hasTokenColor(portrait('portrait/bust_master_kuro'), 'steamWhite'), 'chef white').toBe(
      true,
    );
  });

  it('keeps every prop and wax stamp fully inside its canvas', () => {
    for (const { key, image } of [...portraitA2Frames(), ...uiA2Frames()]) {
      if (!key.startsWith('portrait/') && !key.startsWith('ui/stamp_')) continue;
      const c = CanvasV2.from(image);
      // The card's bubble/bust canvases are fully framed; a crop would leave
      // opaque pixels touching the outermost row or column.
      expect(clippedEdgePixels(c), key).toBe(0);
    }
    // Explicitly guard the five VIP props that previously clipped.
    // prettier-ignore
    const vipProps = ['capt_saba', 'idol_mikan', 'mayor_whiskerton', 'sir_pounce', 'master_kuro', 'lofi_maine_coon'];
    for (const id of vipProps)
      for (const size of ['bubble', 'bust'])
        expect(frames.get(`portrait/${size}_${id}`), `${size}_${id}`).toBeDefined();
  });

  it('uses only PALETTE_V2 pixels in every new frame', () => {
    const keys = new Set(NEW_KEYS().all);
    let checked = 0;
    const bad = [];
    for (const key of keys) {
      const image = frames.get(key);
      expect(image, key).toBeDefined();
      for (let i = 0; i < image.rgba.length; i += 4) {
        if (image.rgba[i + 3] === 0) continue;
        const hex =
          '#' +
          [image.rgba[i], image.rgba[i + 1], image.rgba[i + 2]]
            .map((v) => v.toString(16).padStart(2, '0'))
            .join('');
        if (!palette.has(hex) && bad.length < 5) bad.push(`${key}/${i / 4}=${hex}`);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(10000);
    expect(bad).toEqual([]);
  });
});
