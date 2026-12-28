/** A cat may only go without a target when there is really no room for one. */
import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
import { computeViewport, NO_INSETS } from '../boot/viewport';
import { CAT_MIDDLE, CAT_TOP } from '../world/roomAnchors';
import type { Box, Pair } from './arrange';
import { canArrange } from './arrangeOracle';
import { BUBBLE_H, BUBBLE_TAIL_H, BUBBLE_W } from './kit/bubble';
import { catTarget, MAX_WORLD_CAT_TARGETS } from './worldTargets';
import {
  cameraOn,
  catAt,
  fullHouse,
  isIn,
  only,
  plan,
  SCREENS,
  stageOf,
  TIERS,
} from './worldTargetsFixture';

describe('room for world targets', () => {
  it.each(SCREENS)('%s leaves a cat out only when there is no room for it', (label, view) => {
    // The rules once more, for a check that does not use the planner's own maths. Hit boxes
    // are in device px, bubbles in UI px.
    const { stage, uiZoom, effDpr } = view;
    const half = (catTarget(view) / 2) * uiZoom;
    const miss = Math.ceil(effDpr / 2);
    const step = 2 * half + Math.ceil(8 * effDpr);
    const ui = stageOf(view);
    const [first, last] = [Math.ceil(ui.x), Math.floor(ui.x + ui.w - BUBBLE_W)];
    const inStage = (x: number): number => Math.max(first, Math.min(last, x));
    let out = 0;
    for (const tier of TIERS) {
      const full = fullHouse(tier);
      const all = [...full.day!.seats.keys()];
      const guests = [
        all,
        all.filter((s) => ![1, 3, 6, 9, 11, 14].includes(s)),
        all.filter((s) => ![0, 2, 5, 7, 8, 12].includes(s)),
        ...all.slice(2).map((s) => [s - 2, s - 1, s]), // three neighbours
      ];
      for (const there of guests)
        for (const focus of there) {
          const cam = cameraOn(tier, view, focus);
          const zones = plan(tier, only(full, there), view, 100 + focus, cam);
          const head = ((CAT_TOP - CAT_MIDDLE) * cam.zoom) / uiZoom;
          const cats = there
            .map((seat) => ({ seat, ...catAt(tier, seat, cam, view) }))
            .filter((c) => isIn(c, ui))
            // All of them wait equally long: the focused one comes first, then by seat.
            .sort((a, b) => Number(b.seat === focus) - Number(a.seat === focus) || a.seat - b.seat)
            .map(({ seat, x, y }) => {
              const at = { x: Math.round(x * uiZoom), y: Math.round(y * uiZoom) };
              const target: Box = {
                at,
                min: {
                  x: Math.max(stage.x + half, at.x - half),
                  y: Math.max(stage.y + half, at.y - half),
                },
                max: {
                  x: Math.min(stage.x + stage.w - half, at.x + half),
                  y: Math.min(stage.y + stage.h - half, at.y + half),
                },
              };
              const top = Math.max(Math.ceil(ui.y), Math.round(y - head - 21));
              const bubble: Box = {
                at: { x, y: top },
                // At the furthest it hangs right beside its cat.
                min: { x: inStage(Math.ceil(x - BUBBLE_W - 2)), y: top },
                max: { x: inStage(Math.floor(x + 2)), y: top },
              };
              return { seat, at, target, bubble };
            });
          type Cat = (typeof cats)[number];
          const haveRoom = (chosen: readonly Cat[]): boolean => {
            const each = (ways: Pair['ways']): Pair[] =>
              chosen.flatMap((_, box) =>
                chosen.slice(0, box).map((__, other): Pair => ({ box, other, ways })),
              );
            const offCats = chosen.flatMap((c, box) =>
              cats
                .filter((o) => o !== c)
                .map((o): Pair => ({
                  box,
                  other: o.at,
                  ways: [{ x: half + miss }, { y: half + miss }],
                })),
            );
            const targets = chosen.map((c) => c.target);
            const bubbles = chosen.map((c) => c.bubble);
            return (
              canArrange(targets, [...offCats, ...each([{ x: step }, { y: step }])]) &&
              canArrange(bubbles, each([{ x: BUBBLE_W }, { y: BUBBLE_H + BUBBLE_TAIL_H }]))
            );
          };
          const kept: Cat[] = [];
          for (const cat of cats) {
            if (kept.length === MAX_WORLD_CAT_TARGETS) break;
            if (zones.some((z) => z.seat === cat.seat)) kept.push(cat);
            else {
              out++;
              const at = `${label} ${tier} ${there.join()} focus ${focus}: seat ${cat.seat}`;
              expect(haveRoom([...kept, cat]), `${at} would have room`).toBe(false);
            }
          }
          expect(haveRoom(kept), `${label} ${tier}: the check agrees with the plan`).toBe(true);
        }
    }
    // On small screens this has to come up, or the test shows nothing.
    if (label.startsWith('phone')) expect(out).toBeGreaterThan(0);
  });

  it.each([
    ['small-shop', 360, 640, [0, 1, 2]],
    ['grand-hall', 844, 390, [0, 1, 2]], // the last one fits with its middle at the edge of its box
    ['grand-hall', 844, 390, [13, 14, 15]],
  ] as const)('has room for three neighbours in the %s on %ix%i', (tier, w, h, three) => {
    const phone = computeViewport(w, h, 3, NO_INSETS, { largeUi: true });
    for (const focus of three)
      for (const seat of three) {
        const cam = cameraOn(tier, phone, seat);
        const zones = plan(tier, only(fullHouse(tier), three), phone, 100 + focus, cam);
        if (three.every((s) => isIn(catAt(tier, s, cam, phone), stageOf(phone))))
          expect(zones.map((z) => z.seat).sort((x, y) => x - y)).toEqual(three);
      }
  });
});
