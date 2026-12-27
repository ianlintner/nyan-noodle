import type { SimState } from '../state';
import type { RecipeId, ToppingId } from '../recipes';
import { effectiveMenu } from '../prep';
import { RECIPES } from '../recipes';
import {
  ARRIVAL_JITTER_PCT,
  CART_ARRIVAL_TICKS,
  EAT_TICKS,
  EAT_TICKS_FEVER,
  FIRMNESSES,
  LULL_END_TICK,
  ORDER_TICKS,
  REGULAR_ROLL_PCT,
  SHOP_ARRIVAL_TICKS,
  STALL_ARRIVAL_TICKS,
  WALK_IN_TICKS,
  YAWN_WAIT_TICKS,
} from './constants';
import { jitterOffset, nextU32 } from './rng';
import type { CatVisit, DayTally, LiveDay, LiveEvent, LivePhase } from './types';

type Writable<T> = { -readonly [K in keyof T]: T[K] };

/** Writable working copy used inside one tick; never escapes `step`. */
export interface Draft {
  tick: number;
  phase: LivePhase;
  nextArrivalTick: number;
  rng: { arrivals: number; persona: number; events: number; staff: number };
  special: LiveDay['special'];
  weather: LiveDay['weather'];
  cats: Writable<CatVisit>[];
  seats: (number | null)[];
  nextCatId: number;
  counter: Writable<LiveDay['counter']>;
  stations: LiveDay['stations'];
  flowTenths: number;
  idleTicks: number;
  feverTicks: number;
  comboPct: number;
  events: LiveDay['events'];
  tally: Writable<DayTally>;
  stockRemaining: number;
  pantryBasketUsed: 0 | 1;
  basePrices: LiveDay['basePrices'];
}

export function draftOf(day: LiveDay): Draft {
  return {
    ...day,
    cats: day.cats.map((c) => ({ ...c, requiredToppings: [...c.requiredToppings] })),
    seats: [...day.seats],
    counter: { ...day.counter, toppingsAdded: [...day.counter.toppingsAdded] } as Draft['counter'],
    events: [...day.events],
    tally: { ...day.tally } as Draft['tally'],
    rng: { ...day.rng },
  };
}

export function sealedFrom(d: Draft): LiveDay {
  return {
    tick: d.tick,
    phase: d.phase,
    nextArrivalTick: d.nextArrivalTick,
    rng: { ...d.rng },
    special: d.special,
    weather: d.weather,
    cats: d.cats.map((c) => ({ ...c, requiredToppings: [...c.requiredToppings] })),
    seats: [...d.seats],
    nextCatId: d.nextCatId,
    counter: { ...d.counter, toppingsAdded: [...d.counter.toppingsAdded] } as LiveDay['counter'],
    stations: d.stations,
    flowTenths: d.flowTenths,
    idleTicks: d.idleTicks,
    feverTicks: d.feverTicks,
    comboPct: d.comboPct,
    events: d.events,
    tally: { ...d.tally },
    stockRemaining: d.stockRemaining,
    pantryBasketUsed: d.pantryBasketUsed,
    basePrices: d.basePrices,
  };
}

export function seatedUnservedCount(day: LiveDay | Draft): number {
  return day.cats.filter((c) => c.seat !== null && !c.served).length;
}

function arrivalBase(state: SimState): { lull: number; rush: number } {
  if (state.tierId === 'cart') return CART_ARRIVAL_TICKS;
  if (state.tierId === 'stall') return STALL_ARRIVAL_TICKS;
  return SHOP_ARRIVAL_TICKS;
}

function scheduleArrival(state: SimState, d: Draft, tick: number): void {
  const raw = arrivalBase(state)[tick < LULL_END_TICK ? 'lull' : 'rush'];
  const base = Math.max(10, Math.round((raw * 100) / (100 + state.equipment.signboard * 8)));
  const [u32, seed] = nextU32(d.rng.arrivals);
  d.rng.arrivals = seed;
  d.nextArrivalTick = tick + base + jitterOffset(u32, base, ARRIVAL_JITTER_PCT);
}

/** Spawn one cat: exactly the pinned persona RNG draw order from the spec. */
export function spawnCat(state: SimState, d: Draft, events: LiveEvent[]): void {
  const tick = d.tick;
  const id = d.nextCatId;
  d.nextCatId += 1;
  let seed = d.rng.persona;
  const draw = (): number => {
    const [u32, next] = nextU32(seed);
    seed = next;
    return u32;
  };
  const menu = effectiveMenu(state);
  const recipeId = menu[draw() % menu.length] as RecipeId;
  const firmness = FIRMNESSES[draw() % FIRMNESSES.length]!;
  const toppingCount = state.tierId === 'cart' ? 1 : 1 + (draw() % 2);
  const avail = RECIPES[recipeId].availableToppings;
  const firstIdx = draw() % avail.length;
  const first = avail[firstIdx] as ToppingId;
  const required: ToppingId[] = [first];
  if (toppingCount === 2) {
    required.push(
      avail[(firstIdx + 1 + (draw() % (avail.length - 1))) % avail.length] as ToppingId,
    );
  }
  let regularIndex: number | null = null;
  if (state.regulars.length > 0 && draw() % 100 < REGULAR_ROLL_PCT) {
    regularIndex = draw() % state.regulars.length;
  }
  d.rng.persona = seed;
  d.cats.push({
    id,
    seat: null,
    state: 'queued',
    stateSinceTick: tick,
    waitTicks: 0,
    petCooldownTicks: 0,
    recipeId,
    firmness,
    requiredToppings: required,
    pendingTip: 0,
    served: false,
    regularIndex,
  });
  events.push({ type: 'arrive', tick, catId: id });
  scheduleArrival(state, d, tick);
}

/** Seat the oldest queued cats into the lowest free stools while stock allows. */
export function seatCats(d: Draft, events: LiveEvent[]): void {
  for (const cat of d.cats) {
    if (cat.state !== 'queued') continue;
    if (seatedUnservedCount(d) < d.stockRemaining) {
      const idx = d.seats.findIndex((s) => s === null);
      if (idx < 0) return;
      cat.state = 'walkingIn';
      cat.seat = idx;
      cat.stateSinceTick = d.tick;
      d.seats[idx] = cat.id;
      events.push({ type: 'seat', tick: d.tick, catId: cat.id, amount: idx });
    }
  }
}

/** Last-call queue clearance at tick 1000: no missed count, no yawn/leave pair. */
export function clearQueueAtLastCall(d: Draft, events: LiveEvent[]): void {
  for (const cat of d.cats) {
    if (cat.state !== 'queued') continue;
    cat.state = 'leaving';
    cat.stateSinceTick = d.tick;
    events.push({ type: 'leave', tick: d.tick, catId: cat.id });
  }
}

/** Shared closeout for tick 1250 and `sweep`. */
export function closeDayCats(d: Draft, events: LiveEvent[]): void {
  const closeTick = d.tick;
  for (const cat of d.cats) {
    if (cat.pendingTip > 0) {
      d.tally.tips += cat.pendingTip;
      events.push({ type: 'tip', tick: closeTick, catId: cat.id, amount: cat.pendingTip });
      cat.pendingTip = 0;
    }
    if (cat.state !== 'leaving') {
      cat.state = 'leaving';
      cat.seat = null;
      cat.stateSinceTick = closeTick;
    }
  }
  for (let i = 0; i < d.seats.length; i++) d.seats[i] = null;
  d.tick = 1250;
  d.phase = 'closed';
  events.push({ type: 'phase', tick: closeTick, value: 'closed' });
}

/** Advance every cat's per-tick state machine in id order. */
export function stepCats(d: Draft, events: LiveEvent[]): void {
  for (const cat of d.cats) {
    if (cat.state === 'walkingIn' && d.tick - cat.stateSinceTick >= WALK_IN_TICKS) {
      cat.state = 'ordering';
      cat.stateSinceTick = d.tick;
    } else if (cat.state === 'ordering' && d.tick - cat.stateSinceTick >= ORDER_TICKS) {
      cat.state = 'waiting';
      cat.stateSinceTick = d.tick;
      events.push({ type: 'order', tick: d.tick, catId: cat.id });
    } else if (cat.state === 'waiting') {
      cat.waitTicks += 1;
      if (cat.waitTicks >= YAWN_WAIT_TICKS) {
        if (cat.pendingTip > 0) {
          d.tally.tips += cat.pendingTip;
          events.push({ type: 'tip', tick: d.tick, catId: cat.id, amount: cat.pendingTip });
          cat.pendingTip = 0;
        }
        if (cat.seat !== null) d.seats[cat.seat] = null;
        cat.state = 'leaving';
        cat.seat = null;
        cat.stateSinceTick = d.tick;
        d.tally.missed += 1;
        if (d.counter.focusCatId === cat.id) {
          d.counter = {
            ...d.counter,
            focusCatId: null,
            broth: null,
            brothScore: null,
            noodleScore: null,
            toppingsAdded: [],
            manualServe: d.counter.manualServe,
          };
        }
        events.push({ type: 'yawn', tick: d.tick, catId: cat.id });
        events.push({ type: 'leave', tick: d.tick, catId: cat.id });
      }
    } else if (cat.state === 'eating') {
      const eatDur = d.feverTicks > 0 ? EAT_TICKS_FEVER : EAT_TICKS;
      if (d.tick - cat.stateSinceTick >= eatDur) {
        if (cat.pendingTip > 0) {
          d.tally.tips += cat.pendingTip;
          events.push({ type: 'tip', tick: d.tick, catId: cat.id, amount: cat.pendingTip });
          cat.pendingTip = 0;
        }
        if (cat.seat !== null) d.seats[cat.seat] = null;
        cat.state = 'leaving';
        cat.seat = null;
        cat.stateSinceTick = d.tick;
        events.push({ type: 'leave', tick: d.tick, catId: cat.id });
      }
    }
    cat.petCooldownTicks = Math.max(0, cat.petCooldownTicks - 1);
  }
}
