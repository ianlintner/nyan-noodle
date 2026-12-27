import type { RecipeId, ToppingId } from '../recipes';

export type BrothId = RecipeId;
export type StaffId = number;

export type StationRole = 'broth' | 'noodles' | 'toppings' | 'floor' | 'all-round';

export interface StationState {
  readonly staffId: StaffId;
  readonly role: StationRole;
  readonly level: number;
  readonly pepUntilTick: number;
  readonly pepCooldownUntilTick: number;
  readonly busyUntilTick: number;
}
export type SpecialId = 'extra-chashu' | 'cozy-broth' | 'regulars-night';
export type WeatherId = 'clear' | 'drizzle' | 'breeze' | 'frost';
export type Firmness = 'soft' | 'regular' | 'firm';
export type EventId = string;

export interface MorningChoice {
  readonly specialId: SpecialId;
  readonly weather?: WeatherId;
}

export interface ActiveEvent {
  readonly id: EventId;
  readonly kind: 'lantern-breeze' | 'granny-basket';
  readonly expiresAtTick: number;
  readonly resolved: boolean;
}

export interface CounterState {
  readonly focusCatId: number | null;
  readonly broth: BrothId | null;
  readonly brothScore: number | null;
  readonly noodleScore: number | null;
  readonly toppingsAdded: readonly ToppingId[];
  readonly manualServe: boolean;
  readonly toppingScoreOverride?: number;
}

export type CatState = 'queued' | 'walkingIn' | 'ordering' | 'waiting' | 'eating' | 'leaving';

export interface CatVisit {
  readonly id: number;
  readonly seat: number | null;
  readonly state: CatState;
  readonly stateSinceTick: number;
  readonly waitTicks: number;
  readonly petCooldownTicks: number;
  readonly recipeId: RecipeId;
  readonly firmness: Firmness;
  readonly requiredToppings: readonly ToppingId[];
  readonly pendingTip: number;
  readonly served: boolean;
  readonly regularIndex: number | null;
}

export interface DayTally {
  readonly served: number;
  readonly coins: number;
  readonly tips: number;
  readonly hearts: number;
  readonly perfects: number;
  readonly missed: number;
  readonly repMilli: number;
  readonly warmBowls: number;
  readonly tastyBowls: number;
}

export type LivePhase = 'lull' | 'rush' | 'lastCall' | 'closed';

export interface LiveRng {
  readonly arrivals: number;
  readonly persona: number;
  readonly events: number;
  readonly staff: number;
}

export interface LiveDay {
  readonly tick: number;
  readonly phase: LivePhase;
  readonly nextArrivalTick: number;
  readonly rng: LiveRng;
  readonly special: SpecialId;
  readonly weather: WeatherId;
  readonly cats: readonly CatVisit[];
  readonly seats: readonly (number | null)[];
  readonly nextCatId: number;
  readonly counter: CounterState;
  readonly stations: readonly StationState[];
  readonly flowTenths: number;
  readonly idleTicks: number;
  readonly feverTicks: number;
  readonly comboPct: number;
  readonly events: readonly ActiveEvent[];
  readonly tally: DayTally;
  readonly stockRemaining: number;
  readonly pantryBasketUsed: 0 | 1;
  readonly basePrices: Readonly<Record<RecipeId, number>>;
}

export type Command =
  | { readonly t: 'focus'; readonly cat: number }
  | { readonly t: 'ladle'; readonly broth: BrothId; readonly hold: number }
  | { readonly t: 'noodles'; readonly stop: number }
  | { readonly t: 'topping'; readonly id: ToppingId }
  | { readonly t: 'serve' }
  | { readonly t: 'pet'; readonly cat: number }
  | { readonly t: 'collect'; readonly cat: number }
  | { readonly t: 'event'; readonly id: EventId; readonly action: string }
  | { readonly t: 'pep'; readonly staff: StaffId }
  | { readonly t: 'sweep' };

export interface Stamped {
  readonly tick: number;
  readonly cmd: Command;
}

export type LiveEventType =
  | 'arrive'
  | 'seat'
  | 'order'
  | 'step'
  | 'served'
  | 'tip'
  | 'heart'
  | 'yawn'
  | 'leave'
  | 'flow'
  | 'fever'
  | 'event'
  | 'phase';

export interface LiveEvent {
  readonly type: LiveEventType;
  readonly tick: number;
  readonly catId?: number;
  readonly amount?: number;
  readonly quality?: number;
  readonly value?: string;
}

export interface StepResult {
  readonly day: LiveDay;
  readonly events: readonly LiveEvent[];
  readonly executed: readonly Command[];
}
