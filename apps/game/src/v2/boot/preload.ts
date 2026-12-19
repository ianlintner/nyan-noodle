/** G1.4 asset loading. Vite's no-inline suffix keeps these small files on HTTP. */
import type Phaser from 'phaser';
import fontPngUrl from '../assets/fonts/nyan-pixel.png?url&no-inline';
import fontXmlUrl from '../assets/fonts/nyan-pixel.xml?url&no-inline';
import uiFoodPngUrl from '../assets/atlases/ui-food-0.png?url&no-inline';
import uiFoodJsonUrl from '../assets/atlases/ui-food-0.json?url&no-inline';

export const V2_FONT_KEY = 'nyan-pixel';
export const V2_UI_ATLAS_KEY = 'ui-food-0';

/**
 * Queue the v2 bitmap font and the UI atlas. Safe to call from every scene.
 * LoaderPlugin#list and #inflight are native Set<File>, so spread before .some().
 */
export function preloadV2Assets(scene: Phaser.Scene): void {
  scene.load.bitmapFont(V2_FONT_KEY, fontPngUrl, fontXmlUrl);
  const queued = [...scene.load.list, ...scene.load.inflight].some(
    (file) => file.key === V2_UI_ATLAS_KEY,
  );
  if (!scene.textures.exists(V2_UI_ATLAS_KEY) && !queued)
    scene.load.atlas(V2_UI_ATLAS_KEY, uiFoodPngUrl, uiFoodJsonUrl);
}
