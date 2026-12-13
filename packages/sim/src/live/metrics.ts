import type { SimState } from '../state';
import { seatedUnservedCount } from './cats';
import {
  DAY_TICKS,
  FIRST_ARRIVAL_TICK,
  ORDER_TICKS,
  RUSH_END_TICK,
  WALK_IN_TICKS,
} from './constants';
import { makePolicy } from './policy';
import type { PolicyStyle } from './policy';
import { availableActions, startDay, step } from './step';
import type { Command, LiveDay, LiveEvent, MorningChoice, Stamped } from './types';

/** Stylebook §4 / FUN-1..3 loop measures for one simulated service day. */
export interface LiveMetrics {
  readonly apm: number;
  readonly maxDeadAirTicks: number;
  readonly timeToFirstRewardTicks: number;
}

/** A replay log built from a scripted policy, with actionable counts per tick. */
export interface PolicyRun {
  readonly log: readonly Stamped[];
  readonly day: LiveDay;
  readonly events: readonly LiveEvent[];
  readonly availablePerTick: readonly number[];
}

const MEASURED_TICKS = RUSH_END_TICK; // 0..999: lull + rush
const MINUTES = MEASURED_TICKS / 600; // 100 s = 1.6667 min
const FIRST_ORDER_TICK = FIRST_ARRIVAL_TICK + WALK_IN_TICKS + ORDER_TICKS;

/** Live service end: sold out, nobody seated unserved and no pending tips. */
export function isSoldOutAndClear(day: LiveDay): boolean {
  return (
    day.stockRemaining === 0 &&
    seatedUnservedCount(day) === 0 &&
    day.cats.every((c) => c.pendingTip === 0)
  );
}

/** Longest contiguous run of zero available actions in [start, end). */
export function longestDeadAir(
  availablePerTick: readonly number[],
  start: number,
  end: number,
): number {
  let longest = 0;
  let run = 0;
  for (let t = Math.max(0, start); t < Math.min(end, availablePerTick.length); t++) {
    if ((availablePerTick[t] ?? 1) === 0) {
      run += 1;
      longest = Math.max(longest, run);
    } else {
      run = 0;
    }
  }
  return longest;
}

/** Record a scripted policy run, sampling availableActions BEFORE each step. */
export function recordPolicyRun(
  state: SimState,
  choice: MorningChoice,
  style: PolicyStyle,
): PolicyRun {
  const policy = makePolicy(style);
  let day = startDay(state, choice);
  const log: Stamped[] = [];
  const events: LiveEvent[] = [];
  const availablePerTick: number[] = [];
  for (let t = 0; t <= DAY_TICKS && day.phase !== 'closed'; t++) {
    if (t < MEASURED_TICKS) availablePerTick.push(availableActions(day));
    const cmds: readonly Command[] = policy(state, day);
    for (const cmd of cmds) log.push({ tick: t, cmd });
    const result = step(state, day, cmds);
    day = result.day;
    events.push(...result.events);
  }
  return { log, day, events, availablePerTick };
}

function firstRewardTick(events: readonly LiveEvent[]): number {
  // G2.6 verbatim: first `served`, `tip`, or `heart` LiveEvent on the measured day.
  // Pet hearts are `heart` events too (flow.ts applyPet), so they count here by spec.
  const reward = events.find((e) => e.type === 'served' || e.type === 'tip' || e.type === 'heart');
  return reward ? reward.tick : DAY_TICKS;
}

/** Measure the stylebook loop metrics from a recorded command log (replays via step). */
export function measureLiveDay(
  state: SimState,
  choice: MorningChoice,
  log: readonly Stamped[],
): LiveMetrics {
  const availablePerTick: number[] = [];
  const events: LiveEvent[] = [];
  let day = startDay(state, choice);
  let executed = 0;
  let firstOrder = FIRST_ORDER_TICK;
  let serviceEnd = MEASURED_TICKS;
  let soldOutAndClear = false;
  for (let t = 0; t <= DAY_TICKS && day.phase !== 'closed'; t++) {
    if (t < MEASURED_TICKS) availablePerTick.push(availableActions(day));
    const cmds = log.filter((entry) => entry.tick === t).map((entry) => entry.cmd);
    const result = step(state, day, cmds);
    day = result.day;
    events.push(...result.events);
    if (t < MEASURED_TICKS) {
      executed += result.executed.filter((c) => c.t !== 'focus').length;
    }
    if (result.events.some((e) => e.type === 'order')) firstOrder = Math.min(firstOrder, t);
    if (!soldOutAndClear && isSoldOutAndClear(day)) {
      soldOutAndClear = true;
      serviceEnd = Math.min(MEASURED_TICKS, t);
    }
  }
  return {
    apm: executed / MINUTES,
    maxDeadAirTicks: longestDeadAir(availablePerTick, firstOrder, serviceEnd),
    timeToFirstRewardTicks: firstRewardTick(events),
  };
}
