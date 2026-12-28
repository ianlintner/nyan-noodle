/** Test helper: full shops on many screens, and where their cats are drawn. */
import { defaultItems, type live, type ShopTierId } from '@nyan-noodle/sim';
import { DEFAULT_CHOICE, LiveBridge } from '../meta/liveBridge';
import { computeViewport, NO_INSETS, ROOM_SIZES, type Rect } from '../boot/viewport';
import { cameraScroll } from '../world/camera';
import { CAT_MIDDLE, roomAnchorsFor } from '../world/roomAnchors';
import { planWorldTargets, worldToStageUi, type LiveState, type WorldZone } from './worldTargets';

type CatVisit = ReturnType<typeof live.startDay>['cats'][number];
export type Viewport = ReturnType<typeof computeViewport>;
const VIEWPORTS: readonly (readonly [string, number, number, number])[] = [
  ['phone-portrait', 390, 844, 3],
  ['phone-android', 360, 640, 3],
  ['phone-small', 320, 480, 3],
  ['phone-landscape', 844, 390, 3],
  ['tablet-portrait', 820, 1180, 2],
  ['desktop-1366', 1366, 768, 1],
  ['desktop-1920', 1920, 1080, 1],
  ['desktop-2560', 2560, 1440, 1],
];
export const TIERS: readonly ShopTierId[] = [
  'cart',
  'stall',
  'small-shop',
  'ramen-bar',
  'grand-hall',
];
export const vp = computeViewport(1920, 1080, 1, NO_INSETS);
/** Every screen at both sizes of the interface. */
export const SCREENS = VIEWPORTS.flatMap(([label, w, h, dpr]) =>
  [false, true].map((largeUi): readonly [string, Viewport] => [
    label + (largeUi ? ' large' : ''),
    computeViewport(w, h, dpr, NO_INSETS, { largeUi }),
  ]),
);
/** Dividing device px by the UI zoom is not exact. */
export const HAIR = 1e-6;
export const stageOf = ({ stage, uiZoom }: Viewport): Rect => ({
  x: stage.x / uiZoom,
  y: stage.y / uiZoom,
  w: stage.w / uiZoom,
  h: stage.h / uiZoom,
});

/** A service day with every stool taken; `over` adjusts the cat on each seat. */
export function fullHouse(
  tier: ShopTierId,
  over: (seat: number) => Partial<CatVisit> = () => ({}),
): LiveState {
  const bridge = new LiveBridge({ v2: true, room: tier } as never, { previewRoom: tier });
  bridge.startDay(DEFAULT_CHOICE);
  const state = bridge.getState();
  const cats = state.day!.seats.map((_, seat): CatVisit => ({
    id: 100 + seat,
    seat,
    state: 'waiting',
    stateSinceTick: 0,
    waitTicks: 10,
    petCooldownTicks: 0,
    recipeId: 'shoyu',
    firmness: 'regular',
    requiredToppings: [],
    pendingTip: 0,
    served: false,
    regularIndex: null,
    ...over(seat),
  }));
  return { ...state, day: { ...state.day!, cats, seats: cats.map((c) => c.id) } };
}

/** The same day with cats on these seats only. */
export const only = (state: LiveState, keep: readonly number[]): LiveState => ({
  ...state,
  day: {
    ...state.day!,
    seats: state.day!.seats.map((id, seat) => (keep.includes(seat) ? id : null)),
    cats: state.day!.cats.filter((c) => keep.includes(c.seat!)),
  },
});
export const anchorsOf = (tier: ShopTierId) => roomAnchorsFor(tier, defaultItems(tier));
export const cameraOn = (tier: ShopTierId, view: Viewport, seat = 0) =>
  cameraScroll(view.stage, ROOM_SIZES[tier], view.effDpr, anchorsOf(tier).seatFeet(seat));
export const plan = (
  tier: ShopTierId,
  state: LiveState,
  view: Viewport = vp,
  focusedCatId?: number,
  cam = cameraOn(tier, view),
): readonly WorldZone[] =>
  planWorldTargets({ state, cam, vp: view, anchors: anchorsOf(tier), focusedCatId }).zones;
/** Where the middle of the cat on `seat` is drawn, in UI px. */
export const catAt = (
  tier: ShopTierId,
  seat: number,
  cam: ReturnType<typeof cameraOn>,
  view: Viewport,
) => {
  const feet = anchorsOf(tier).seatFeet(seat);
  return worldToStageUi({ x: feet.x, y: feet.y - CAT_MIDDLE }, cam, view);
};
/** Phaser's own test of a hit box: a point on the edge is inside. */
export const isIn = (p: { readonly x: number; readonly y: number }, r: Rect): boolean =>
  p.x >= r.x - HAIR && p.x <= r.x + r.w + HAIR && p.y >= r.y - HAIR && p.y <= r.y + r.h + HAIR;
/** Clear space between two rectangles, edge to edge; negative means overlap. */
export const edgeGap = (a: Rect, b: Rect): number =>
  Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), b.y - (a.y + a.h), a.y - (b.y + b.h));
