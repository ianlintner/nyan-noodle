/** World-space -> stage-UI targeting helpers shared by UiScene and target tests.
 * Extracted from UiScene.ts to keep both files under the 400 LOC cap. */
import type { Insets, Rect, ViewportModel } from '../boot/viewport';
import type { LiveBridge } from '../meta/liveBridge';
import type { RoomAnchors } from '../world/roomStage';

export type LiveState = ReturnType<LiveBridge['getState']>;

export type WorldCamera = {
  readonly zoom: number;
  readonly scrollX: number;
  readonly scrollY: number;
};
/** At most four world-space cat targets, even in the 18-seat Grand Hall. */
export const MAX_WORLD_CAT_TARGETS = 4;
/** Exact device-pixel -> UI transform (single projection, never double-applied). */
export function worldToStageUi(
  world: { readonly x: number; readonly y: number },
  cam: WorldCamera,
  vp: Pick<ViewportModel, 'stage' | 'uiZoom'>,
): { readonly x: number; readonly y: number } {
  const devX = vp.stage.x + (world.x - cam.scrollX) * cam.zoom;
  const devY = vp.stage.y + (world.y - cam.scrollY) * cam.zoom;
  return { x: devX / vp.uiZoom, y: devY / vp.uiZoom };
}

/** Symmetric push-apart guard for 30x30 zones when Z drops to 2. */
export function seatRects(
  anchors: readonly ({ readonly x: number; readonly y: number } | null)[],
  vp: ViewportModel,
  safe: Insets,
): (MutableRect | null)[] {
  const out: (MutableRect | null)[] = anchors.map((a) =>
    a ? { x: a.x - 15, y: a.y - 15, w: 30, h: 30 } : null,
  );
  if (out.some((r) => !r)) return out;
  // U3: 8 CSS px clearance, expressed in UI px for this viewport.
  const gapUi = Math.ceil((8 * vp.effDpr) / vp.uiZoom);
  const minDist = 30 + gapUi;
  const minX = (vp.stage.x + safe.left) / vp.uiZoom;
  const maxX = (vp.stage.x + vp.stage.w - safe.right) / vp.uiZoom;
  for (let i = 1; i < out.length; i++) {
    const a = out[i - 1]!;
    const b = out[i]!;
    const ax = a.x + 15;
    const bx = b.x + 15;
    if (bx - ax >= minDist) continue;
    const mid = (ax + bx) / 2;
    let left = mid - minDist / 2;
    let right = mid + minDist / 2;
    if (left < minX) {
      left = minX;
      right = Math.min(maxX, left + minDist);
    } else if (right > maxX) {
      right = maxX;
      left = Math.max(minX, right - minDist);
    }
    a.x = left - 15;
    b.x = right - 15;
  }
  return out;
}

type MutableRect = { x: number; y: number; w: number; h: number };
export type WorldZone = { seat: number; catId: number; rect: MutableRect };
/**
 * Plan the visible, separated world targets for one frame. Candidates follow
 * the priority order focused > tipped > waiting > other; lower-priority cats
 * are nudged or skipped rather than breaking the U3 8 CSS px gap.
 */
export function planWorldTargets(opts: {
  readonly state: LiveState;
  readonly cam: WorldCamera;
  readonly vp: ViewportModel;
  readonly anchors: RoomAnchors;
  readonly seatCount: number;
  readonly focusedCatId?: number;
}): { readonly zones: readonly WorldZone[]; readonly seatRects: readonly (MutableRect | null)[] } {
  const { state, cam, vp, anchors, seatCount } = opts;
  const day = state.day;
  const cats = day?.cats ?? [];
  const seatOwner = new Map<number, number>();
  if (day)
    for (let seat = 0; seat < day.seats.length; seat++) {
      const id = day.seats[seat];
      if (id !== null && id !== undefined) seatOwner.set(seat, id);
    }
  const project = (seat: number): { x: number; y: number } => {
    const feet = anchors.seatFeet(seat);
    return worldToStageUi({ x: feet.x, y: feet.y - 22 }, cam, {
      stage: vp.stage,
      uiZoom: vp.uiZoom,
    });
  };
  const rects: (Rect | null)[] = Array.from({ length: seatCount }, (_, seat) => {
    const catId = seatOwner.get(seat);
    if (!day || catId === undefined) return null;
    const cat = cats.find((c) => c.id === catId);
    if (!cat || cat.state === 'queued') return null;
    const p = project(seat);
    const rect: Rect = { x: p.x - 15, y: p.y - 15, w: 30, h: 30 };
    const stage = {
      x: vp.stage.x / vp.uiZoom,
      y: vp.stage.y / vp.uiZoom,
      w: vp.stage.w / vp.uiZoom,
      h: vp.stage.h / vp.uiZoom,
    };
    const cx = p.x;
    const cy = p.y;
    if (
      cx < stage.x + 15 ||
      cx > stage.x + stage.w - 15 ||
      cy < stage.y + 15 ||
      cy > stage.y + stage.h - 15
    )
      return null; // stage-clip: never expose a scrolled-off phantom target
    return rect;
  });
  const gapUi = Math.ceil((8 * vp.effDpr) / vp.uiZoom);
  const priority = (catId: number): number => {
    if (catId === opts.focusedCatId) return 0;
    const cat = cats.find((c) => c.id === catId);
    if ((cat?.pendingTip ?? 0) > 0) return 1;
    if ((cat?.waitTicks ?? 0) > 0) return 2;
    return 3;
  };
  const candidates = [...seatOwner.entries()]
    .filter(([seat]) => seat < seatCount && rects[seat])
    .map(([seat, catId]) => ({ seat, catId, priority: priority(catId) }))
    .sort((a, b) =>
      a.priority !== b.priority
        ? a.priority - b.priority
        : a.priority === 2
          ? (cats.find((c) => c.id === b.catId)?.waitTicks ?? 0) -
              (cats.find((c) => c.id === a.catId)?.waitTicks ?? 0) || a.seat - b.seat
          : a.seat - b.seat,
    );
  const zones: WorldZone[] = [];
  const collides = (rect: Rect): boolean =>
    zones.some(
      (z) =>
        Math.abs(z.rect.x + 15 - (rect.x + 15)) < gapUi &&
        Math.abs(z.rect.y + 15 - (rect.y + 15)) < gapUi,
    );
  for (const c of candidates) {
    const base = rects[c.seat]!;
    let rect: Rect = { ...base };
    if (collides(rect)) {
      const nudges: readonly [number, number][] = [
        [30 + gapUi, 0],
        [-30 - gapUi, 0],
        [0, 30 + gapUi],
        [0, -30 - gapUi],
      ];
      const stage = {
        x: vp.stage.x / vp.uiZoom + 15,
        y: vp.stage.y / vp.uiZoom + 15,
        w: vp.stage.w / vp.uiZoom - 15,
        h: vp.stage.h / vp.uiZoom - 15,
      };
      for (const [dx, dy] of nudges) {
        const candidate: Rect = {
          ...base,
          x: Math.max(stage.x, Math.min(stage.x + stage.w - 30, base.x + dx)),
          y: Math.max(stage.y, Math.min(stage.y + stage.h - 30, base.y + dy)),
        };
        if (!collides(candidate)) {
          rect = candidate;
          break;
        }
      }
    }
    if (collides(rect)) {
      rects[c.seat] = null; // lower-priority target loses this frame
      continue;
    }
    rects[c.seat] = rect;
    zones.push({ seat: c.seat, catId: c.catId, rect });
    if (zones.length >= MAX_WORLD_CAT_TARGETS) break;
  }
  return { zones, seatRects: rects };
}
