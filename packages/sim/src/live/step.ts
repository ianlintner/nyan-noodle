import { seatCount } from '../build';
import { STOCK_BOWL_COST } from '../prep';
import { salePrice, stockCap } from '../prep';
import type { SimState } from '../state';
import {
  DAY_TICKS,
  FIRST_ARRIVAL_TICK,
  G2_EVENT_EXPIRY_TICK,
  G2_EVENT_TICK,
  IDLE_DECAY_EVERY_TICKS,
  IDLE_DECAY_FLOW,
  IDLE_DECAY_START_TICKS,
  LIVE_AUTO_REFILL_BY_TIER,
  LIVE_BASKET_BOWLS,
  LULL_END_TICK,
  RUSH_END_TICK,
  equipmentLevel,
} from './constants';
import {
  clearQueueAtLastCall,
  closeDayCats,
  draftOf,
  seatCats,
  sealedFrom,
  spawnCat,
  stepCats,
} from './cats';
import { applyCounterCommand } from './counter';
import { applyEventClear, applyPet, collectTip } from './flow';
import { hashLiveDay } from './hash';
import { nextU32, seedStreams } from './rng';
import { buildStations, stepStations } from './stations';
import type {
  Command,
  LiveDay,
  LiveEvent,
  LivePhase,
  MorningChoice,
  Stamped,
  StepResult,
} from './types';

export { hashLiveDay };

const zeroCounter = (manualServe: boolean): LiveDay['counter'] => ({
  focusCatId: null,
  broth: null,
  brothScore: null,
  noodleScore: null,
  toppingsAdded: [],
  manualServe,
});

/** Morning setup: C5 precedence (basket for broke/empty, else free auto-refill). */
export function startDay(
  state: SimState,
  choice: MorningChoice,
  opts: { manualServe?: boolean } = {},
): LiveDay {
  const brokeAndEmpty = state.stock === 0 && state.economy.fishCoins < STOCK_BOWL_COST;
  const stockRemaining = brokeAndEmpty
    ? LIVE_BASKET_BOWLS
    : Math.max(
        state.stock,
        Math.min(
          stockCap(state.tierId),
          LIVE_AUTO_REFILL_BY_TIER[state.tierId] + equipmentLevel(state.equipment?.burner) * 2,
        ),
      );
  const [arrivals, persona, events, staff] = seedStreams(state.seed, state.clock.day);
  const prices: Record<'shoyu' | 'miso' | 'tonkotsu', number> = {
    shoyu: salePrice(state, 'shoyu'),
    miso: salePrice(state, 'miso'),
    tonkotsu: salePrice(state, 'tonkotsu'),
  };
  return {
    tick: 0,
    phase: 'lull',
    nextArrivalTick: FIRST_ARRIVAL_TICK,
    rng: { arrivals, persona, events, staff },
    special: choice.specialId,
    weather: choice.weather ?? 'clear',
    cats: [],
    seats: Array(Math.max(1, seatCount(state))).fill(null),
    nextCatId: 1,
    counter: zeroCounter(opts.manualServe === true),
    stations: buildStations(state.staff),
    flowTenths: 0,
    idleTicks: 0,
    feverTicks: 0,
    comboPct: 100,
    events: [],
    tally: {
      served: 0,
      coins: 0,
      tips: 0,
      hearts: 0,
      perfects: 0,
      missed: 0,
      repMilli: 0,
      warmBowls: 0,
      tastyBowls: 0,
    },
    stockRemaining,
    pantryBasketUsed: brokeAndEmpty ? 1 : 0,
    basePrices: prices,
  };
}

function phaseAt(tick: number): LivePhase {
  if (tick >= DAY_TICKS) return 'closed';
  if (tick >= RUSH_END_TICK) return 'lastCall';
  if (tick >= LULL_END_TICK) return 'rush';
  return 'lull';
}

/** True when a command is currently actionable under G2.1 preconditions. */
function isAccepted(cmd: Command, d: ReturnType<typeof draftOf>): boolean {
  const focused = d.cats.find((c) => c.id === d.counter.focusCatId);
  switch (cmd.t) {
    case 'focus':
      return d.cats.some((c) => c.id === cmd.cat && c.state === 'waiting' && !c.served);
    case 'ladle':
      return (
        focused?.state === 'waiting' &&
        !focused.served &&
        d.counter.broth === null &&
        cmd.broth === focused.recipeId
      );
    case 'noodles':
      return (
        focused?.state === 'waiting' &&
        !focused.served &&
        d.counter.broth !== null &&
        d.counter.noodleScore === null
      );
    case 'topping':
      return (
        focused?.state === 'waiting' &&
        !focused.served &&
        d.counter.broth !== null &&
        d.counter.noodleScore !== null &&
        focused.requiredToppings.includes(cmd.id) &&
        !d.counter.toppingsAdded.includes(cmd.id)
      );
    case 'serve':
      return (
        focused?.state === 'waiting' &&
        !focused.served &&
        d.counter.broth !== null &&
        d.counter.noodleScore !== null
      );
    case 'pet':
      return d.cats.some(
        (c) => c.id === cmd.cat && c.state === 'waiting' && c.petCooldownTicks === 0,
      );
    case 'collect':
      return (d.cats.find((c) => c.id === cmd.cat)?.pendingTip ?? 0) > 0;
    case 'event':
      return cmd.action === 'clear' && d.events.some((e) => e.id === cmd.id && !e.resolved);
    case 'pep':
      return d.stations.some((s) => s.staffId === cmd.staff && d.tick >= s.pepCooldownUntilTick);
    case 'sweep':
      return d.phase === 'lastCall';
  }
}

/** Count of actionable commands right now (for policies in later tickets). */
export function availableActions(day: LiveDay): number {
  let n = day.cats.filter((c) => c.state === 'waiting' && !c.served).length;
  n += day.events.filter((e) => !e.resolved).length;
  n += day.cats.filter((c) => c.pendingTip > 0).length;
  const hasWaitingOrOrdering = day.cats.some(
    (c) => c.state === 'waiting' || c.state === 'ordering',
  );
  if (hasWaitingOrOrdering) {
    n += day.stations.filter((s) => day.tick >= s.pepCooldownUntilTick).length;
  }
  return n;
}

/** Advance one 100 ms tick. Pure: the input state and day are never mutated. */
export function step(
  state: SimState,
  day: LiveDay,
  cmds: readonly Command[],
  knivesBonus = equipmentLevel(state.equipment?.knives) * 3,
): StepResult {
  if (day.phase === 'closed') return { day, events: [], executed: [] };
  const d = draftOf(day);
  const events: LiveEvent[] = [];
  const executed: Command[] = [];
  const nextPhase = phaseAt(d.tick);
  if (nextPhase === 'closed') {
    closeDayCats(d, events);
    return { day: sealedFrom(d), events, executed: [] };
  }
  if (nextPhase !== d.phase) {
    d.phase = nextPhase;
    events.push({ type: 'phase', tick: d.tick, value: nextPhase });
  }

  d.feverTicks = Math.max(0, d.feverTicks - 1);
  d.idleTicks += 1;
  if (
    d.idleTicks >= IDLE_DECAY_START_TICKS &&
    (d.idleTicks - IDLE_DECAY_START_TICKS) % IDLE_DECAY_EVERY_TICKS === 0
  ) {
    const before = d.flowTenths;
    d.flowTenths = Math.max(0, d.flowTenths - IDLE_DECAY_FLOW);
    if (d.flowTenths !== before) events.push({ type: 'flow', tick: d.tick, amount: d.flowTenths });
  }

  if (d.tick === d.nextArrivalTick && (d.phase === 'lull' || d.phase === 'rush')) {
    spawnCat(state, d, events);
  }
  if (state.clock.day >= 2 && d.tick === G2_EVENT_TICK) {
    const [u32, seed] = nextU32(d.rng.events);
    d.rng.events = seed;
    d.events = [
      ...d.events,
      {
        id: 'ev-450',
        kind: u32 % 2 === 0 ? 'lantern-breeze' : 'granny-basket',
        expiresAtTick: G2_EVENT_EXPIRY_TICK,
        resolved: false,
      },
    ];
  }
  d.events = d.events.filter((e) => d.tick < e.expiresAtTick);

  seatCats(d, events);
  if (d.tick === RUSH_END_TICK) clearQueueAtLastCall(d, events);

  // Step (5): invalid commands are ignored; accepted ones apply in array order.
  for (const cmd of cmds) {
    if (!isAccepted(cmd, d)) continue;
    executed.push(cmd);
    d.idleTicks = 0;
    if (cmd.t === 'sweep') {
      closeDayCats(d, events);
      return { day: sealedFrom(d), events, executed };
    }
    if (cmd.t === 'pet') {
      applyPet(d, cmd.cat, events);
    } else if (cmd.t === 'collect') {
      collectTip(d, cmd.cat, events);
    } else if (cmd.t === 'event') {
      const event = d.events.find((e) => e.id === cmd.id && !e.resolved);
      if (event) applyEventClear(d, event, events);
    } else {
      applyCounterCommand(cmd, d, events, knivesBonus);
    }
  }
  // Step (6): staff stations cook, serve, clean up and soothe (never reset idleTicks).
  stepStations(d, events, knivesBonus);
  stepCats(d, events);
  d.tick += 1;
  return { day: sealedFrom(d), events, executed };
}

/** Pure in-day replay (settle lands in G2.3). */
export function replayDay(
  state: SimState,
  choice: MorningChoice,
  log: readonly Stamped[],
): { day: LiveDay; events: readonly LiveEvent[]; hash: string } {
  let day = startDay(state, choice);
  const events: LiveEvent[] = [];
  for (let t = 0; t <= DAY_TICKS && day.phase !== 'closed'; t++) {
    const cmds = log.filter((entry) => entry.tick === t).map((entry) => entry.cmd);
    const result = step(state, day, cmds);
    day = result.day;
    events.push(...result.events);
  }
  return { day, events, hash: hashLiveDay(day) };
}
