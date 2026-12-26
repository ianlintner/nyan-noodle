/** HUD day ring geometry: the stroke must stay inside its 32x28 pill. */
import { describe, expect, it } from 'vitest';
import { arcFitRadius, arcOuterRadius, ARC_STROKE } from './progressArc';

describe('hud day ring', () => {
  // HudOverlay: day pill 32x28 at hud origin (+114, +4); ring box 22 px at
  // (+119, +7) (dx 5, dy 3); the factory uses arcFitRadius(22) = 8.5.
  const pill = { x: 114, y: 4, w: 32, h: 28 };
  const box = { x: 119, y: 7, size: 22 };
  const radius = arcFitRadius(box.size);

  it('spans inside the pill on all four sides', () => {
    const outer = arcOuterRadius(radius);
    const cx = box.x + box.size / 2;
    const cy = box.y + box.size / 2;
    expect(cx - outer, 'left').toBeGreaterThan(pill.x);
    expect(cx + outer, 'right').toBeLessThan(pill.x + pill.w);
    expect(cy - outer, 'top').toBeGreaterThan(pill.y);
    expect(cy + outer, 'bottom').toBeLessThan(pill.y + pill.h);
  });

  it('fits the ring box and leaves the stroke visible', () => {
    expect(arcOuterRadius(radius)).toBeLessThan(box.size / 2);
    expect(ARC_STROKE).toBe(3);
  });
});
