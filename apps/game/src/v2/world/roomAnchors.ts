/** Pure room geometry, derived from the sim layout. The stage, cats, camera,
 * lights and tap targets all read this one source, so they cannot drift apart.
 * No Phaser import. */
import {
  activeSeats,
  cookSpot,
  entryCell,
  getTier,
  type BuildItem,
  type GridCell,
  type ShopTierId,
} from '@nyan-noodle/sim';
import type { LightSource } from './lighting';

export type Point = { readonly x: number; readonly y: number };
export type RoomAnchors = {
  seatFeet(seat: number): Point;
  doorFeet(): Point;
  staffAnchor(stationIndex: number): Point;
  /** Middle of the stoves: where a panning camera rests when no order is in focus. */
  stoveCentre(): Point;
};

export const TILE = 32;
/** Interior cell (0,0) starts one tile in: a side wall and the eave row come first. */
export const ORIGIN = 32;
/** Middle and top of a cat sprite, in texels above its seat or door anchor. */
export const CAT_MIDDLE = 40;
export const CAT_TOP = 60;
/** Smallest gap between two staff cats that share one row of cook spots. */
export const STAFF_SPACING = 14;
const COOK_SLOTS = 4;

/** Centre of an interior cell in room texels. */
export const cellCentre = (cell: GridCell): Point => ({
  x: ORIGIN + cell.x * TILE + TILE / 2,
  y: ORIGIN + cell.y * TILE + TILE / 2,
});
/** Bottom-centre of an interior cell: where feet and furniture touch the floor. */
export const cellFeet = (cell: GridCell): Point => ({
  x: ORIGIN + cell.x * TILE + TILE / 2,
  y: ORIGIN + (cell.y + 1) * TILE,
});

/** The Cart keeps its original hand-placed anchors and lights. */
export const CART_ANCHORS: RoomAnchors = {
  seatFeet: (seat) => ({ x: 80 + Math.min(Math.max(0, seat), 1) * 64, y: 160 }),
  doorFeet: () => ({ x: 112, y: 224 }),
  staffAnchor: (idx) => ({
    x: [72, 96, 128, 112, 160][idx] ?? 112,
    y: idx === 3 ? 196 : 112,
  }),
  stoveCentre: () => ({ x: 112, y: 48 }),
};
const CART_LIGHTS: readonly LightSource[] = [
  { x: 56, y: 48, kind: 'lantern' },
  { x: 112, y: 48, kind: 'stove' },
  { x: 168, y: 48, kind: 'lantern' },
];

/** Every stove, or one stand-in at the back wall while the shop has none. */
function stoveCells(tierId: ShopTierId, items: readonly BuildItem[]): readonly GridCell[] {
  const stoves = items.filter((i) => i.kind === 'stove');
  return stoves.length > 0 ? stoves : [{ x: Math.floor(getTier(tierId).gridWidth / 2), y: 0 }];
}

/**
 * One spot per cooking slot. A slot takes its own stove's cook spot when free;
 * extra cooks step sideways (+14, -14, +28, ...) to the first place that is
 * inside the walls and clear of every cat already standing in that row. An edge
 * stove therefore spreads its cooks inwards instead of piling them on the wall.
 */
function cookSpots(tierId: ShopTierId, items: readonly BuildItem[]): readonly Point[] {
  const width = getTier(tierId).gridWidth * TILE;
  const minX = ORIGIN + TILE / 2;
  const maxX = ORIGIN + width - TILE / 2;
  const stoves = stoveCells(tierId, items);
  const taken: Point[] = [cellCentre(entryCell(tierId))]; // the floor cat waits here
  const maxRing = 2 * Math.ceil(width / STAFF_SPACING);
  return Array.from({ length: COOK_SLOTS }, (_, slot) => {
    const home = cellCentre(cookSpot(stoves[slot % stoves.length]!));
    const free = (x: number): boolean =>
      x >= minX &&
      x <= maxX &&
      taken.every((p) => p.y !== home.y || Math.abs(p.x - x) >= STAFF_SPACING);
    let spot = home;
    for (let ring = Math.floor(slot / stoves.length); ring <= maxRing; ring++) {
      const x = home.x + (ring % 2 === 1 ? 1 : -1) * STAFF_SPACING * Math.ceil(ring / 2);
      if (!free(x)) continue;
      spot = { x, y: home.y };
      break;
    }
    taken.push(spot);
    return spot;
  });
}

/** Anchors for one tier and layout. */
export function roomAnchorsFor(tierId: ShopTierId, items: readonly BuildItem[]): RoomAnchors {
  if (tierId === 'cart') return CART_ANCHORS;
  const seats = activeSeats(tierId, items);
  const entry = entryCell(tierId);
  const cooks = cookSpots(tierId, items);
  const stoves = stoveCells(tierId, items).map(cellCentre);
  const mean = (pick: (p: Point) => number): number =>
    Math.round(stoves.reduce((sum, p) => sum + pick(p), 0) / stoves.length);
  const doorFeet = (): Point => cellCentre({ x: entry.x, y: entry.y + 1 });
  return {
    doorFeet,
    seatFeet: (seat) => {
      const stool = seats[Math.min(Math.max(0, seat), seats.length - 1)];
      return stool ? cellFeet(stool) : doorFeet();
    },
    staffAnchor: (idx) => {
      if (idx === 3) return cellCentre(entry);
      const slot = idx === 4 ? 3 : idx;
      return cooks[((slot % COOK_SLOTS) + COOK_SLOTS) % COOK_SLOTS]!;
    },
    stoveCentre: () => ({ x: mean((p) => p.x), y: mean((p) => p.y) }),
  };
}

/** A glow for every stove and lantern the shop really has, wherever it stands. */
export function roomLightsFor(
  tierId: ShopTierId,
  items: readonly BuildItem[],
): readonly LightSource[] {
  if (tierId === 'cart') return CART_LIGHTS;
  return [
    ...stoveCells(tierId, items).map((c) => ({ ...cellCentre(c), kind: 'stove' as const })),
    ...items
      .filter((i) => i.kind === 'lantern')
      .map((i) => ({ ...cellCentre(i), kind: 'lantern' as const })),
  ];
}
