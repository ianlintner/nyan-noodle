/**
 * The camera for a crowd of four or more waiting cats on a phone, shared by the world
 * scene and the tests. Pure: no Phaser, no registry.
 */
import type { Rect, ViewportModel } from '../boot/viewport';
import {
  cameraScroll,
  coverZoom,
  crowdZoom,
  fitCrowd,
  framesCrowd,
  type FollowTarget,
  type RoomBounds,
  type WorldCamera,
} from '../world/camera';
import { CAT_MIDDLE } from '../world/roomAnchors';
import { catTarget } from './worldTargets';

export type CrowdFrame = {
  readonly zoom: number;
  readonly follow: FollowTarget | undefined;
  /** True when the camera has to leave the fit framing at all. */
  readonly framed: boolean;
  /** True when the picture is narrower than the room: the camera pans to the focused cat. */
  readonly pans: boolean;
};

export type CrowdFrameOpts = {
  readonly vp: Pick<ViewportModel, 'stage' | 'effDpr' | 'uiZoom' | 'size'>;
  readonly room: RoomBounds;
  readonly base: number;
  /** Middle points of the waiting cats, in world texels. */
  readonly waiting: readonly FollowTarget[];
  /** Middle point of the focused cat, in world texels, when it is known. */
  readonly focus: FollowTarget | null;
};

/** Where a cat stands, as the camera wants it: the middle of the cat, not its feet. */
export const catMiddle = (feet: FollowTarget): FollowTarget => ({
  x: feet.x,
  y: feet.y - CAT_MIDDLE,
});

/** Whether the picture at `zoom` is narrower than the room, so the camera pans. */
export function crowdNeedsPan(stage: Rect, zoom: number, room: RoomBounds): boolean {
  return room.w * zoom > stage.w || room.h * zoom > stage.h;
}

/**
 * The camera for one zoom, or undefined when the camera can stay at the fit framing: a
 * fit room shows the whole room, so only a widened zoom or a picture narrower than the
 * room is worth a follow target.
 */
export function crowdCameraAt(opts: CrowdFrameOpts & { readonly zoom: number }): {
  follow: FollowTarget | undefined;
  framed: boolean;
  pans: boolean;
} {
  const { vp, room, base, waiting, focus, zoom } = opts;
  const { stage } = vp;
  const fits = room.w * zoom <= stage.w && room.h * zoom <= stage.h;
  const pans = crowdNeedsPan(stage, zoom, room);
  // A panning row frames the focused cat (the first waiting cat when none is in focus):
  // the picture cannot hold the whole group then.
  const anchor = focus ?? (pans ? (waiting[0] ?? null) : null);
  const group = fitCrowd(stage, room, zoom, waiting, anchor);
  const framed = group !== null || framesCrowd(zoom, base, stage, room) || pans;
  if (fits && !framed) return { follow: undefined, framed: false, pans };
  return { follow: group ?? focus ?? undefined, framed, pans };
}

/**
 * The camera for a crowd of waiting cats: widen the zoom only when the planner can hold
 * every waiting cat at a wider zoom and cannot at the fit zoom, and frame the focused cat
 * together with as many of its waiting neighbours as the picture holds.
 */
export function crowdFrame(opts: CrowdFrameOpts & { readonly holds: (zoom: number) => boolean }): {
  frame: CrowdFrame;
  camera: WorldCamera;
} {
  const { vp, room, base, holds } = opts;
  const wanted = crowdZoom(catTarget(vp), vp.effDpr, vp.uiZoom, base);
  const cover = Math.max(base, coverZoom(vp.stage, room));
  const candidates = [...new Set([base, wanted, cover])].filter((z) => z >= base);
  // Kept when the fit zoom holds them all; otherwise the first wider zoom that does.
  const zoom = holds(base) ? base : (candidates.find((z) => z > base && holds(z)) ?? base);
  const at = crowdCameraAt({ ...opts, zoom });
  return {
    frame: { zoom, follow: at.follow, framed: at.framed, pans: at.pans },
    camera: cameraScroll(
      vp.stage,
      room,
      vp.effDpr,
      at.follow,
      false,
      zoom > base ? zoom : undefined,
    ),
  };
}
