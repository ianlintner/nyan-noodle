import type Phaser from 'phaser';
import { isPortrait } from '../config';
import { PAUSE_SCENE_KEY } from '../audio/pause';
import { createButton } from '../theme/hud';

const WIDTH = 84;
/** Native position of the button in each scene, in space no other control uses. */
const PLACES: Readonly<
  Record<string, readonly [x: number, y: number, height: number, width: number]>
> = {
  TitleScene: [390, 30, 14, WIDTH],
  ServiceScene: [30, 226, 14, WIDTH],
  ShopScene: [284, 252, 14, WIDTH],
  ReportScene: [104, 244, 18, WIDTH],
  UpgradeScene: [196, 244, 18, WIDTH],
  RegularsScene: [104, 240, 18, WIDTH],
  [PAUSE_SCENE_KEY]: [304, 196, 16, WIDTH],
};
/** Prep has no footer/header room, so its button owns the free header band in
 * each orientation: landscape y=2..32 above the message/callout band at y=34,
 * portrait y=2..30 beside the Day/coins header, clear of the help button at x=286. */
const PREP_PLACE: Readonly<
  Record<'portrait' | 'landscape', readonly [x: number, y: number, height: number, width: number]>
> = {
  portrait: [182, 2, 28, 90],
  // Far right, clear of the Day/help/coins header and of the (omitted) tier
  // name, which the Goals panel already shows.
  landscape: [380, 2, 30, 90],
};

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
  const place =
    scene.scene.key === 'PrepScene'
      ? PREP_PLACE[isPortrait() ? 'portrait' : 'landscape']
      : PLACES[scene.scene.key];
  if (!place || !fullscreenAvailable()) return;
  const [x, y, height, width] = place;
  const label = (): string => (fullscreenOwner() ? 'Exit full screen' : 'Full screen');
  const button = createButton(scene, x, y, width, height, label(), toggleFullscreen);
  // With a separate HUD camera (the shop), only that one may draw it.
  if (scene.cameras.cameras.length > 1) scene.cameras.main.ignore(button.container);
  const update = (): void => button.setLabel(label());
  const watched = documents();
  for (const doc of watched) doc.addEventListener('fullscreenchange', update);
  scene.events.once('shutdown', () => {
    for (const doc of watched) doc.removeEventListener('fullscreenchange', update);
  });
}
