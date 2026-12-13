import { PEP_COOLDOWN_TICKS, STATION_ROLES } from './constants';
import type { StationState } from './types';
import type { StaffModel } from '../staff';
import type { Draft } from './cats';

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

/** Step (6): index-0 broth staff auto-focuses, arms and completes a ladle timer. */
export function stepBrothStation(d: Draft): void {
  const station = d.stations[0];
  if (!station || station.role !== 'broth' || station.level < 1) return;
  let cat = d.cats.find((c) => c.id === d.counter.focusCatId);
  if (d.counter.focusCatId === null) {
    cat = d.cats.find((c) => c.state === 'waiting' && !c.served);
    if (cat) {
      const manualServe = d.counter.manualServe;
      d.counter = {
        focusCatId: cat.id,
        broth: null,
        brothScore: null,
        noodleScore: null,
        toppingsAdded: [],
        manualServe,
      };
    }
  }
  if (!cat || cat.state !== 'waiting' || cat.served || d.counter.broth !== null) return;
  if (station.busyUntilTick === d.tick) {
    const q = Math.min(92, 72 + 5 * (station.level - 1));
    d.counter = {
      ...d.counter,
      broth: cat.recipeId,
      brothScore: Math.floor(((q - 60) * 1000 + 20) / 40),
    };
    d.stations = d.stations.map((s, idx) => (idx === 0 ? { ...s, busyUntilTick: -1 } : s));
  } else if (station.busyUntilTick < d.tick) {
    const duration = station.pepUntilTick > d.tick ? 6 : 10;
    d.stations = d.stations.map((s, idx) =>
      idx === 0 ? { ...s, busyUntilTick: d.tick + duration } : s,
    );
  }
}
