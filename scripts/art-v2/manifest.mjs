// Shared frame table for the v2 atlas pipeline. The single source of truth for
// frame keys, sizes, pivots and page membership; the rig/pieces own the pixels.
const cat = { page: 'cats-0', outlined: true, extruded: false, trimmed: true };
const tile = { page: 'world-0', outlined: false, extruded: true, trimmed: false };
const prop = { page: 'world-0', outlined: true, extruded: false, trimmed: false };
const fx = { page: 'world-0', outlined: false, extruded: false, trimmed: false };
const food = { page: 'ui-food-0', outlined: true, extruded: false, trimmed: false };
const backdrop = { page: 'world-0', outlined: false, extruded: true, trimmed: false };
const icon = { page: 'ui-food-0', outlined: true, extruded: false, trimmed: false };

export const CATEGORIES = { cat, tile, prop, fx, backdrop, food, icon };

export const ANIMATIONS = { idle: 4, walk: 6, slurp: 6 };

const frames = [];
for (const [anim, count] of Object.entries(ANIMATIONS))
  for (let i = 0; i < count; i++)
    frames.push({
      key: `cat/tabby/${anim}_${i}`,
      category: 'cat',
      w: 32,
      h: 48,
      pivot: { x: 0.5, y: 44 / 48 },
    });
for (let i = 0; i < 4; i++)
  frames.push({ key: `tile/cart_floor_${i}`, category: 'tile', w: 32, h: 32, pivot: null });
for (let i = 0; i < 2; i++)
  frames.push({ key: `tile/cart_wall_${i}`, category: 'tile', w: 32, h: 32, pivot: null });
frames.push({
  key: 'prop/lantern_bracket',
  category: 'prop',
  w: 32,
  h: 48,
  pivot: { x: 0.5, y: 1 },
});
frames.push({ key: 'fx/shadow_small', category: 'fx', w: 24, h: 8, pivot: null });
frames.push({ key: 'food/bowl_tonkotsu_counter', category: 'food', w: 64, h: 64, pivot: null });
frames.push({ key: 'food/bowl_tonkotsu_table', category: 'food', w: 24, h: 20, pivot: null });

/** @type {{ key: string, category: string, w: number, h: number, pivot: {x:number,y:number}|null }[]} */
export const FRAMES = frames;
