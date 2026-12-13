/**
 * G1.3 single interactive-target registry. The audit module owns the pure data;
 * this module bridges Phaser display objects and hit boxes to it.
 */
import type Phaser from 'phaser';
import type { Rect, ViewportModel } from '../boot/viewport';
import {
  registerAuditTarget,
  setAuditTargetBounds,
  setAuditTargetVisible,
  unregisterAuditTarget,
  type AuditTargetEntry,
} from './audit';

type Obj = Phaser.GameObjects.GameObject & {
  x: number;
  y: number;
  displayOriginX?: number;
  displayOriginY?: number;
  parentContainer?: Obj | null;
  setInteractive: (config: { useHandCursor: boolean }) => unknown;
  input?: { hitArea?: { width?: number; height?: number } } | null;
};

export type TargetSpec = {
  id: string;
  group: string;
  zone: 'hud' | 'counter' | 'sheet' | 'world';
  uiW: number;
  uiH: number;
  words: number;
  uiX?: number;
  uiY?: number;
};

const minPx = (zone: TargetSpec['zone']): number => (zone === 'counter' ? 32 : 30);

/** Walk the full container chain to get top-left UI coords (Phaser 4 containers have 0.5 origin). */
function topLeft(obj: Obj, spec: TargetSpec): { x: number; y: number } {
  let px = 0;
  let py = 0;
  let p = obj.parentContainer;
  while (p) {
    px += p.x;
    py += p.y;
    p = p.parentContainer;
  }
  return {
    x: spec.uiX ?? (obj.parentContainer ? px + obj.x : obj.x - (obj.displayOriginX ?? 0)),
    y: spec.uiY ?? (obj.parentContainer ? py + obj.y : obj.y - (obj.displayOriginY ?? 0)),
  };
}

/** Register an interactive object and apply a hit box of at least minUiPx. */
export function registerTarget(scene: Phaser.Scene, obj: Obj, spec: TargetSpec): void {
  const vp = scene.registry.get('v2Viewport') as ViewportModel | undefined;
  if (!vp) throw new Error('registerTarget: v2Viewport is missing from the scene registry');
  const min = minPx(spec.zone);
  // Enforce the binding touch-target floor in every build, not just dev.
  if (spec.uiW < min || spec.uiH < min) {
    throw new Error(`${spec.id}: target must be >= ${min} UI px (got ${spec.uiW}x${spec.uiH})`);
  }
  const { x, y } = topLeft(obj, spec);
  const uiRect: Rect = { x, y, w: spec.uiW, h: spec.uiH };
  const entry: AuditTargetEntry = {
    id: spec.id,
    group: spec.group,
    zone: spec.zone,
    uiW: spec.uiW,
    uiH: spec.uiH,
    words: spec.words,
    uiRect,
  };
  registerAuditTarget(entry);
  obj.setInteractive({ useHandCursor: true });
  const hit = obj.input?.hitArea;
  if (hit) {
    hit.width = Math.max(min, spec.uiW);
    hit.height = Math.max(min, spec.uiH);
  }
}

export function setTargetBounds(id: string, uiRect: Rect): void {
  setAuditTargetBounds(id, uiRect);
}

export function setTargetVisible(id: string, visible: boolean): void {
  setAuditTargetVisible(id, visible);
}

export function unregisterTarget(id: string): void {
  unregisterAuditTarget(id);
}
