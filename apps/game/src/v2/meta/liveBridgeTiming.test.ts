import { expect, it } from 'vitest';
import { live } from '@nyan-noodle/sim';
import { readV2Flags } from '../boot/flag';
import { LiveBridge, STEP_MS } from './liveBridge';

it('timestamps only the first served bowl per day, before notifying listeners', () => {
  const b = new LiveBridge(readV2Flags('?v2=1&seed=42'));
  b.startDay();
  for (let i = 0; i < 60; i++) b.advance(STEP_MS);
  const cat = b.getState().day!.cats.find((c) => c.state === 'waiting')!;
  b.enqueueUser({ t: 'pet', cat: cat.id });
  b.advance(STEP_MS);
  expect(b.getDebugState().firstRewardAtMs).not.toBeNull();
  expect(b.getDebugState().firstServedAtMs).toBeNull();

  const policy = live.makePolicy('master');
  const before = performance.now();
  let first: number | null = null;
  let sawServedInCallback = false;
  b.subscribe((notice) => {
    if (notice.kind !== 'events' || !notice.events.some((e) => e.type === 'served')) return;
    const at = b.getDebugState().firstServedAtMs;
    expect(at).not.toBeNull();
    expect(at).toBeGreaterThanOrEqual(before);
    expect(at).toBeLessThanOrEqual(performance.now());
    first ??= at;
    sawServedInCallback = true;
  });
  // Advance exactly one tick at a time: the timestamp must stay null until
  // the very advance whose served count first increases, then be set.
  let servedOnFirstAdvance: number | null = null;
  for (let i = 0; i < 2000 && b.getState().phase === 'service'; i++) {
    const { preDayState, day } = b.getState();
    const servedBefore = b.getDebugState().served;
    expect(b.getDebugState().firstServedAtMs).toBeNull();
    for (const cmd of policy(preDayState!, day!)) b.enqueue(cmd);
    b.advance(STEP_MS);
    const servedAfter = b.getDebugState().served;
    if (servedOnFirstAdvance === null && servedAfter > servedBefore) {
      servedOnFirstAdvance = servedAfter;
      expect(sawServedInCallback).toBe(true);
      expect(b.getDebugState().firstServedAtMs).not.toBeNull();
      break;
    }
    expect(b.getDebugState().firstServedAtMs).toBeNull();
  }
  expect(servedOnFirstAdvance).not.toBeNull();
  const latched = b.getDebugState().firstServedAtMs;
  expect(first).toBe(latched);

  // Later served events must not move the latched timestamp.
  for (let i = 0; i < 2000 && b.getState().phase === 'service'; i++) {
    const { preDayState, day } = b.getState();
    for (const cmd of policy(preDayState!, day!)) b.enqueue(cmd);
    b.advance(STEP_MS);
  }
  expect(b.getDebugState().served).toBeGreaterThan(1);
  expect(b.getDebugState().firstServedAtMs).toBe(latched);
  b.nextDay();
  b.startDay();
  expect(b.getDebugState().firstServedAtMs).toBeNull();
  expect(b.getDebugState().firstRewardAtMs).toBeNull();
});
