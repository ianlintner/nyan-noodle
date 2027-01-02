import type { Firmness, SpecialId } from './types';

/** 100 ms per sim tick. */
export const TICKS_PER_SECOND = 10;
export const DAY_TICKS = 1250;
export const LULL_END_TICK = 330;
export const RUSH_END_TICK = 1000;
export const FIRST_ARRIVAL_TICK = 5;
export const G2_EVENT_TICK = 450;
export const G2_EVENT_EXPIRY_TICK = 600;

export const TIER_ARRIVAL_TICKS = {
  cart: { lull: 100, rush: 80 },
  stall: { lull: 75, rush: 58 },
  'small-shop': { lull: 55, rush: 42 },
  'ramen-bar': { lull: 40, rush: 30 },
  'grand-hall': { lull: 30, rush: 22 },
} as const;
export const ARRIVAL_JITTER_PCT = 15;

export const FIRMNESSES: readonly Firmness[] = ['soft', 'regular', 'firm'];
export const REGULAR_ROLL_PCT = 30;

export const WALK_IN_TICKS = 15;
export const ORDER_TICKS = 10;
export const YAWN_WAIT_TICKS = 250;
export const EAT_TICKS = 60;
export const EAT_TICKS_FEVER = 48;
export const LEAVE_TICKS = 15;
export const PET_COOLDOWN_TICKS = 120;
export const PET_SOOTHE_TICKS = 80;
export const HOT_FRESH_TICKS = 60;
export const FEVER_DURATION_TICKS = 150;
export const PEP_DURATION_TICKS = 100;
export const PEP_COOLDOWN_TICKS = 300;

export const LIVE_BASKET_BOWLS = 6;
/** Morning auto-refill bowls per shop tier (Cart pinned at 12 for the canonical step hash). */
export const LIVE_AUTO_REFILL_BY_TIER = {
  cart: 12,
  stall: 20,
  'small-shop': 32,
  'ramen-bar': 50,
  'grand-hall': 80,
} as const;

export const IDLE_DECAY_START_TICKS = 80;
export const IDLE_DECAY_EVERY_TICKS = 10;
export const IDLE_DECAY_FLOW = 15;
export const EVENT_CLEAR_FLOW = 150;
export const GRANNY_BASKET_STOCK = 4;
export const PET_FLOW_GAIN = 60;
export const FLOW_MAX = 1000;
export const COMBO_MIN = 100;
export const COMBO_MAX = 150;
export const COMBO_STEP = 5;
export const FLOW_TENTHS_PER_UNIT = 10;

export const BROTH_BAND_LO = 580;
export const BROTH_BAND_HI = 920;
export const BROTH_DIST_SCALE = 400;
export const NOODLE_DIST_SCALE = 350;
export const NOODLE_BANDS = {
  soft: [450, 650],
  regular: [600, 800],
  firm: [750, 950],
} as const;

export const QUALITY_WEIGHTS = { broth: 300, noodles: 450, toppings: 250 } as const;
export const QUALITY_BASE = 60;
export const QUALITY_SPAN = 40;
export const QUALITY_WARM_HI = 74;
export const QUALITY_TASTY_HI = 89;
export const TIP_PCT = { warm: 5, tasty: 18, 'purr-fect': 35 } as const;
export const REP_MILLI = { warm: 10, tasty: 25, 'purr-fect': 50 } as const;
export const FLOW_GAIN = { warm: 40, tasty: 100, 'purr-fect': 160 } as const;
export const HEART_SPARKS = { warm: 0, tasty: 1, 'purr-fect': 2 } as const;
export const FEVER_TIP_MULT = 150;
export const EXTRA_CHASHU_COINS = 2;
export const SPECIAL_COZY_QUALITY = 6;
export const TIP_BONUS_PURR = 2;
export const TIP_BONUS_HOT = 2;

export const SPECIAL_EFFECTS: Readonly<Record<SpecialId, string>> = {
  'extra-chashu': '+2 coins per bowl',
  'cozy-broth': '+6 quality on miso and tonkotsu',
  'regulars-night': '+1 heart spark per bowl',
};

export const STATION_ROLES = ['broth', 'noodles', 'toppings', 'floor', 'all-round'] as const;

/**
 * Imported saves may carry malformed equipment levels. Live arithmetic must
 * never produce NaN, so clamp to the owned 0..3 integer range at every read.
 */
export function equipmentLevel(raw: unknown): number {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= 3 ? raw : 0;
}
