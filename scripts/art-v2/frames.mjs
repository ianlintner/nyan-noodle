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

// Built pixel buffers are deterministic; share them across module instances in
// the same worker so atlas, validation and sheet tests don't redraw every frame.
const CACHE = Symbol.for('nyan.v2.frames.cache');
/** @returns {{key:string,image:{w:number,h:number,rgba:Uint8Array}}[]} in manifest order. */
export function buildAllManifestFrames(defs = FRAMES) {
  let built = globalThis[CACHE];
  if (!built) {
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
      ].map((f) => [f.key, f.image]),
    );
    globalThis[CACHE] = built;
  }
  return defs.map((def) => {
    const image = built.get(def.key);
    if (!image) throw new Error(`No built frame for ${def.key}`);
    if (image.w !== def.w || image.h !== def.h)
      throw new Error(`Frame ${def.key} is ${image.w}x${image.h}, expected ${def.w}x${def.h}`);
    return { key: def.key, image };
  });
}
