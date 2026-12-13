import { PEP_COOLDOWN_TICKS, STATION_ROLES } from './constants';
import type { StationState } from './types';
import type { StaffModel } from '../staff';

/** Fixed role mapping by roster index; the player station is not in this list. */
export function buildStations(staff: StaffModel): readonly StationState[] {
  return staff.roster.map((member, idx) => ({
    staffId: member.id,
    role: STATION_ROLES[idx] ?? 'floor',
    level: member.level,
    pepUntilTick: -PEP_COOLDOWN_TICKS,
    pepCooldownUntilTick: 0,
    busyUntilTick: -1,
  }));
}
