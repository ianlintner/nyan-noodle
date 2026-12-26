import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
import { DEFAULT_CHOICE, LiveBridge } from '../meta/liveBridge';
import { computeViewport, type ViewportModel } from '../boot/viewport';
import { roomAnchorsFor } from '../world/roomStage';
import { defaultItems } from '@nyan-noodle/sim';
import { MAX_WORLD_CAT_TARGETS, planWorldTargets, worldToStageUi } from './worldTargets';

const vp: ViewportModel = computeViewport(1920, 1080, 1, {
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
});

describe('worldTargets', () => {
  it('projects world feet exactly once into stage UI space', () => {
    const cam = { zoom: 2, scrollX: 40, scrollY: 12 };
    expect(worldToStageUi({ x: 100, y: 80 }, cam, vp)).toEqual({
      x: (vp.stage.x + 120) / vp.uiZoom,
      y: (vp.stage.y + 136) / vp.uiZoom,
    });
  });

  it('never registers more than four targets and keeps an 8 CSS px gap', () => {
    const bridge = new LiveBridge({ v2: true, room: 'grand-hall' } as never, {
      previewRoom: 'grand-hall',
    });
    bridge.startDay(DEFAULT_CHOICE);
    const anchors = roomAnchorsFor('grand-hall', defaultItems('grand-hall'));
    const plan = planWorldTargets({
      state: bridge.getState(),
      cam: { zoom: 2, scrollX: 0, scrollY: 0 },
      vp,
      anchors,
      seatCount: bridge.getState().day!.seats.length,
    });
    expect(plan.zones.length).toBeLessThanOrEqual(MAX_WORLD_CAT_TARGETS);
    for (let i = 0; i < plan.zones.length; i++)
      for (let j = i + 1; j < plan.zones.length; j++) {
        const a = plan.zones[i]!.rect;
        const b = plan.zones[j]!.rect;
        expect(
          Math.max(Math.abs(a.x + 15 - (b.x + 15)), Math.abs(a.y + 15 - (b.y + 15))) * vp.uiZoom,
        ).toBeGreaterThanOrEqual(8);
      }
  });

  it('clips scrolled-off seats out of the target list', () => {
    const bridge = new LiveBridge({ v2: true, room: 'grand-hall' } as never, {
      previewRoom: 'grand-hall',
    });
    bridge.startDay(DEFAULT_CHOICE);
    const anchors = roomAnchorsFor('grand-hall', defaultItems('grand-hall'));
    const plan = planWorldTargets({
      state: bridge.getState(),
      cam: { zoom: 2, scrollX: 900, scrollY: 900 },
      vp,
      anchors,
      seatCount: bridge.getState().day!.seats.length,
    });
    expect(plan.zones).toEqual([]);
  });
});
