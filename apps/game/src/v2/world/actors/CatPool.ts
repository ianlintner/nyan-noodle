/**
 * G3.2 cat sprite pool. One stable actor per cat id, recycled across days and
 * hidden whenever the bridge leaves 'service'. Zero input targets: all taps on
 * cats are registered by UiScene as world.cat.<seat> zones.
 */
import type Phaser from 'phaser';
import { V2_COATS, createCatActor, mapCoat, type CatActorHandle, type V2Coat } from './CatActor';
import type { LiveBridge, BridgeNotice } from '../../meta/liveBridge';
import type { Point, RoomAnchors } from '../roomAnchors';

type CatVisit = ReturnType<LiveBridge['getState']>['day'] extends infer D
  ? D extends { cats: readonly (infer C)[] }
    ? C
    : never
  : never;

export type CatPoolHandle = {
  sync(day: ReturnType<LiveBridge['getState']>['day']): void;
  worldAnchor(seat: number): { x: number; y: number } | null;
  /** Live feet of one cat, for the camera and for coins, hearts and tips. */
  feetOf(catId: number): Point | null;
  destroy(): void;
  readonly size: number;
};

/** Sim cat coat: regulars use their atlas-mapped coat; walk-ins use id % 4. */
export function coatFor(cat: CatVisit, regulars: readonly { coat: string }[]): V2Coat {
  if (cat.regularIndex !== null) {
    const coat = regulars[cat.regularIndex]?.coat;
    if (coat) return mapCoat(coat as Parameters<typeof mapCoat>[0]);
  }
  return V2_COATS[cat.id % 4]!;
}

export function createCatPool(
  scene: Phaser.Scene,
  bridge: LiveBridge,
  regulars: () => readonly { coat: string }[] = () => [],
  getAnchors?: () => RoomAnchors,
): CatPoolHandle {
  const actors = new Map<number, { actor: CatActorHandle; coat: V2Coat }>();
  let phase = bridge.getState().phase;
  const clear = (): void => {
    for (const { actor } of actors.values()) actor.destroy();
    actors.clear();
  };
  const unsubscribe = bridge.subscribe((notice: BridgeNotice) => {
    if (notice.kind === 'phase') {
      phase = notice.phase;
      // Cat ids start again at 1 each day: never reuse yesterday's coat or stool.
      if (phase === 'service') clear();
      else for (const { actor } of actors.values()) actor.setVisible(false);
    }
  });

  return {
    get size() {
      return actors.size;
    },
    sync(day) {
      if (!day || phase !== 'service') {
        for (const { actor } of actors.values()) actor.setVisible(false);
        return;
      }
      const liveIds = new Set(day.cats.map((c) => c.id));
      for (const [id, entry] of actors)
        if (!liveIds.has(id)) {
          entry.actor.destroy();
          actors.delete(id);
        }
      for (const cat of day.cats) {
        let entry = actors.get(cat.id);
        if (!entry) {
          const coat = coatFor(cat, regulars());
          entry = { actor: createCatActor(scene, cat, coat, getAnchors), coat };
          actors.set(cat.id, entry);
        }
        const seat = cat.seat ?? day.seats.findIndex((id) => id === cat.id);
        entry.actor.update(cat, day.tick, seat < 0 ? null : seat);
      }
    },
    worldAnchor(seat) {
      if (phase !== 'service') return null;
      const day = bridge.getState().day;
      if (!day) return null;
      const id = day.seats[seat];
      if (id === null || id === undefined) return null;
      return actors.get(id)?.actor.worldAnchor() ?? null;
    },
    feetOf: (catId) => actors.get(catId)?.actor.feet() ?? null,
    destroy() {
      unsubscribe();
      clear();
    },
  };
}
