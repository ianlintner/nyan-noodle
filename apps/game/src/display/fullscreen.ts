import type Phaser from 'phaser';
import { isPortrait } from '../config';
import { PAUSE_SCENE_KEY } from '../audio/pause';
import { createButton } from '../theme/hud';

/** Native position of the button in each scene, in space no other control uses. */
const PLACES: Readonly<Record<string, readonly [x: number, y: number, height: number]>> = {
  TitleScene: [390, 30, 14],
  PrepScene: [170, 244, 18],
  ServiceScene: [30, 226, 14],
  ShopScene: [284, 252, 14],
  ReportScene: [104, 244, 18],
  UpgradeScene: [196, 244, 18],
  RegularsScene: [104, 240, 18],
  [PAUSE_SCENE_KEY]: [304, 196, 16],
};
const WIDTH = 84;

/** This page, then the hub page around it: the cabinet can put the game's frame in full screen. */
function documents(): Document[] {
  const docs = [document];
  try {
    if (window.parent !== window) docs.push(window.parent.document);
  } catch {
    // A page on another origin cannot be read; only this document counts.
  }
  return docs;
}

function fullscreenOwner(): Document | undefined {
  return documents().find((doc) => doc.fullscreenElement);
}

/** iPhones have no full screen for web pages, so no button is offered there. */
export function fullscreenAvailable(): boolean {
  return document.fullscreenEnabled === true;
}

/**
 * Enter or leave full screen. The whole page is the target, so everything the game shows comes
 * along. A browser refusal leaves the game as it was.
 */
export function toggleFullscreen(): void {
  const owner = fullscreenOwner();
  const change = owner ? owner.exitFullscreen() : document.documentElement.requestFullscreen();
  void change.catch(() => undefined);
}

/** F toggles full screen in every scene. Escape also leaves it, handled by the browser. */
export function bindFullscreenKey(): void {
  if (!fullscreenAvailable()) return;
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== 'f') return;
    toggleFullscreen();
  });
}

/** True over the shop's button (plus touch padding), so taps there never hit the shop floor. */
export function overShopFullscreen(x: number, y: number): boolean {
  const [left, top, height] = PLACES.ShopScene!;
  return (
    fullscreenAvailable() &&
    x >= left - 5 &&
    x <= left + WIDTH + 5 &&
    y >= top - 5 &&
    y <= top + height + 5
  );
}

/** Add the labelled button to a scene that has a place for it, and keep its label current. */
export function addFullscreenButton(scene: Phaser.Scene): void {
  const place = PLACES[scene.scene.key];
  if (!place || !fullscreenAvailable()) return;
  // Portrait Prep's top band is taken by the Day/coins header and its help
  // button, and the landscape place (170,244) sits on the stock header, so
  // there is no clean spot in the 320 frame: skip it there (the browser
  // chrome still offers full screen).
  if (scene.scene.key === 'PrepScene' && isPortrait()) return;
  const [x, y, height] = place;
  const label = (): string => (fullscreenOwner() ? 'Exit full screen' : 'Full screen');
  const button = createButton(scene, x, y, WIDTH, height, label(), toggleFullscreen);
  // With a separate HUD camera (the shop), only that one may draw it.
  if (scene.cameras.cameras.length > 1) scene.cameras.main.ignore(button.container);
  const update = (): void => button.setLabel(label());
  const watched = documents();
  for (const doc of watched) doc.addEventListener('fullscreenchange', update);
  scene.events.once('shutdown', () => {
    for (const doc of watched) doc.removeEventListener('fullscreenchange', update);
  });
}
