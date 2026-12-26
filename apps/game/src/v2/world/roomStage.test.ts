import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
import { activeSeats, defaultItems, entryCell, getTier, type ShopTierId } from '@nyan-noodle/sim';
import { CART_ANCHORS, roomAnchorsFor } from './roomStage';

const TIERS: readonly ShopTierId[] = ['cart', 'stall', 'small-shop', 'ramen-bar', 'grand-hall'];

describe('shared room anchors', () => {
  it('keeps Cart frozen anchors', () => {
    expect(CART_ANCHORS.seatFeet(0)).toEqual({ x: 80, y: 160 });
    expect(CART_ANCHORS.seatFeet(1)).toEqual({ x: 144, y: 160 });
    expect(CART_ANCHORS.doorFeet()).toEqual({ x: 112, y: 224 });
    expect(CART_ANCHORS.staffAnchor(3)).toEqual({ x: 112, y: 196 });
  });

  it('derives door and clamped seat feet from the sim layout for every tier', () => {
    for (const tier of TIERS.filter((t) => t !== 'cart')) {
      const items = defaultItems(tier);
      const anchors = roomAnchorsFor(tier, items);
      const entry = entryCell(tier);
      expect(anchors.doorFeet()).toEqual({
        x: 32 + entry.x * 32 + 16,
        y: 32 + (entry.y + 1) * 32 + 16,
      });
      const seats = activeSeats(tier, items);
      expect(anchors.seatFeet(0)).toEqual({
        x: 32 + seats[0]!.x * 32 + 16,
        y: 32 + seats[0]!.y * 32 + 32,
      });
      // Out-of-range seats clamp to the last real stool instead of undefined
      expect(anchors.seatFeet(99)).toEqual(anchors.seatFeet(seats.length - 1));
    }
  });

  it('gives cooking staff distinct pixels even with a single stove', () => {
    const sparse = defaultItems('grand-hall').filter((i) => i.kind !== 'stove');
    const anchors = roomAnchorsFor('grand-hall', sparse);
    const spots = [0, 1, 2, 4].map((idx) => anchors.staffAnchor(idx));
    expect(new Set(spots.map((p) => `${p.x},${p.y}`)).size).toBe(4);
    const width = getTier('grand-hall').gridWidth;
    for (const p of spots) {
      expect(p.x).toBeGreaterThanOrEqual(48);
      expect(p.x).toBeLessThanOrEqual(32 + width * 32 - 16);
    }
  });
});
