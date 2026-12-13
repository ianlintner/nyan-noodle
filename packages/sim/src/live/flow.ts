import {
  EVENT_CLEAR_FLOW,
  FEVER_DURATION_TICKS,
  FLOW_GAIN,
  FLOW_MAX,
  GRANNY_BASKET_STOCK,
  PET_COOLDOWN_TICKS,
  PET_FLOW_GAIN,
  PET_SOOTHE_TICKS,
} from './constants';
import type { Draft } from './cats';
import type { QualityBand } from './counter';
import type { ActiveEvent, LiveEvent } from './types';

/** Pure Lantern Heat helpers. All mutation goes through the `Draft` passed in. */

/** Add heat while not in Golden Fever; emit `flow` or the `fever` transition. */
export function addFlow(d: Draft, amount: number, events: LiveEvent[], tick = d.tick): void {
  if (d.feverTicks > 0 || amount <= 0) return;
  const next = d.flowTenths + amount;
  if (next >= FLOW_MAX) {
    d.flowTenths = 0;
    d.feverTicks = FEVER_DURATION_TICKS;
    events.push({ type: 'fever', tick, amount: FEVER_DURATION_TICKS });
    return;
  }
  d.flowTenths = next;
  events.push({ type: 'flow', tick, amount: next });
}

/** Warm / Tasty / Purr-fect heat gain, wired into the `serve` commit. */
export function flowForBand(d: Draft, band: QualityBand, events: LiveEvent[]): void {
  addFlow(d, FLOW_GAIN[band], events);
}

/** C4: unlimited petting, one 120-tick cooldown per cat, soothe 80 waitTicks. */
export function applyPet(d: Draft, catId: number, events: LiveEvent[]): void {
  const cat = d.cats.find((c) => c.id === catId);
  if (!cat || cat.state !== 'waiting' || cat.petCooldownTicks !== 0) return;
  cat.petCooldownTicks = PET_COOLDOWN_TICKS;
  cat.waitTicks = Math.max(0, cat.waitTicks - PET_SOOTHE_TICKS);
  d.tally = { ...d.tally, hearts: d.tally.hearts + 1 };
  events.push({ type: 'heart', tick: d.tick, catId, amount: 1 });
  addFlow(d, PET_FLOW_GAIN, events);
}

/** Claim a cat's pending tip; callers only invoke this when it is > 0. */
export function collectTip(d: Draft, catId: number, events: LiveEvent[]): void {
  const cat = d.cats.find((c) => c.id === catId);
  if (!cat || cat.pendingTip <= 0) return;
  const amount = cat.pendingTip;
  d.tally = { ...d.tally, tips: d.tally.tips + amount };
  cat.pendingTip = 0;
  events.push({ type: 'tip', tick: d.tick, catId, amount });
}

/** Clear an event: +150 heat, with +4 stock for Obaa-nyan's basket. */
export function applyEventClear(d: Draft, event: ActiveEvent, events: LiveEvent[]): void {
  d.events = d.events.map((e) => (e.id === event.id ? { ...e, resolved: true } : e));
  if (event.kind === 'granny-basket') d.stockRemaining += GRANNY_BASKET_STOCK;
  events.push({ type: 'event', tick: d.tick, value: event.kind });
  addFlow(d, EVENT_CLEAR_FLOW, events);
}
