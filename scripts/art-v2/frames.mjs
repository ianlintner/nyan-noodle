// The one aggregation point between frame builders and the atlas/contact-sheet
// pipelines. Enforces manifest sizes exactly as build.mjs did historically.
import { FRAMES } from './manifest.mjs';
import { tabbyFrames } from './rig/tabby.mjs';
import { coatFrames } from './rig/coats.mjs';
import { expressionFrames } from './rig/expressions.mjs';
import { accessoryFrames } from './rig/accessories.mjs';
import { portraitFrames } from './rig/portraits.mjs';
import { bowlFrames } from './pieces/bowl.mjs';
import { cartFrames } from './pieces/cartCorner.mjs';
import { cartTrimFrames } from './pieces/cartTiles.mjs';
import { cartPropFrames } from './pieces/cartProps.mjs';
import { alleyBackdropFrames } from './pieces/alleyBackdrop.mjs';
import { weatherFrames } from './pieces/weather.mjs';
import { vesselFrames } from './pieces/vessels.mjs';
import { counterFoodFrames } from './pieces/counterFood.mjs';
import { ingredientIconFrames } from './pieces/ingredients.mjs';
import { nineSliceFrames } from './pieces/nineSlices.mjs';
import { uiIconFrames } from './pieces/uiIcons.mjs';
import { stampFrames } from './pieces/stamps.mjs';
import { crestFrames } from './pieces/crest.mjs';
import { lightingFxFrames } from './pieces/lightingFx.mjs';
import { tierTileFrames } from './pieces/tierTiles.mjs';
import { remodelSkinFrames } from './pieces/remodelSkins.mjs';
import { shopPropFrames } from './pieces/shopProps.mjs';
import { decorPropFrames } from './pieces/decorProps.mjs';
import { a2CatFrames } from './rig/animsA2.mjs';
import { a2AccessoryFrames } from './rig/accessoriesA2.mjs';
import { portraitA2Frames } from './rig/portraitsA2.mjs';
import { keepsakeFrames } from './pieces/keepsakes.mjs';
import { foodA2Frames } from './pieces/foodA2.mjs';
import { uiA2Frames } from './pieces/uiA2.mjs';

// Built pixel buffers are deterministic, but callers may mutate the frames they
// receive (tests do). Cache the immutable builder output privately per manifest
// and hand out a fresh rgba copy on every call. No global symbol: a manifest
// change is detected by identity, and no other module can reach in and poison
// the cache.
let cachedManifest;
let built;
/** @returns {{key:string,image:{w:number,h:number,rgba:Uint8Array}}[]} in manifest order. */
export function buildAllManifestFrames(defs = FRAMES) {
  if (!built || cachedManifest !== FRAMES) {
    cachedManifest = FRAMES;
    built = new Map(
      [
        ...tabbyFrames(),
        ...bowlFrames(),
        ...cartFrames(),
        ...cartTrimFrames(),
        ...cartPropFrames(),
        ...alleyBackdropFrames(),
        ...weatherFrames(),
        ...coatFrames(),
        ...expressionFrames(),
        ...accessoryFrames(),
        ...portraitFrames(),
        ...vesselFrames(),
        ...counterFoodFrames(),
        ...ingredientIconFrames(),
        ...nineSliceFrames(),
        ...uiIconFrames(),
        ...stampFrames(),
        ...crestFrames(),
        ...lightingFxFrames(),
        ...tierTileFrames(),
        ...remodelSkinFrames(),
        ...shopPropFrames(),
        ...decorPropFrames(),
        ...a2CatFrames(),
        ...a2AccessoryFrames(),
        ...portraitA2Frames(),
        ...keepsakeFrames(),
        ...foodA2Frames(),
        ...uiA2Frames(),
      ].map((f) => [f.key, f.image]),
    );
  }
  return defs.map((def) => {
    const image = built.get(def.key);
    if (!image) throw new Error(`No built frame for ${def.key}`);
    if (image.w !== def.w || image.h !== def.h)
      throw new Error(`Frame ${def.key} is ${image.w}x${image.h}, expected ${def.w}x${def.h}`);
    return { key: def.key, image: { w: image.w, h: image.h, rgba: image.rgba.slice() } };
  });
}
