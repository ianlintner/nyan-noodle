/** G1.4 asset loading. Vite's no-inline suffix keeps these small files on HTTP. */
import type Phaser from 'phaser';
import fontPngUrl from '../assets/fonts/nyan-pixel.png?url&no-inline';
import fontXmlUrl from '../assets/fonts/nyan-pixel.xml?url&no-inline';

export const V2_FONT_KEY = 'nyan-pixel';

/** Queue the v2 bitmap font for a scene. Safe to call from every scene. */
export function preloadV2Assets(scene: Phaser.Scene): void {
  scene.load.bitmapFont(V2_FONT_KEY, fontPngUrl, fontXmlUrl);
}
