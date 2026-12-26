import type Phaser from 'phaser';
import { NATIVE_HEIGHT, NATIVE_WIDTH } from '../config';

type Camera = Phaser.Cameras.Scene2D.Camera;

/** What a camera looks at, in native units, independent of the canvas resolution. */
interface NativeView {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

const views = new WeakMap<Camera, NativeView>();
/** Changes whenever a scene's canvas resolution changes. Gestures recorded in canvas pixels
 * are invalid across a change: their baselines and deltas must be rebased, not reused. */
const epochs = new WeakMap<Phaser.Scene, number>();

/** Canvas pixels per native pixel right now. Pointer x/y are in canvas pixels: divide by this. */
export function renderScale(scene: Phaser.Scene): number {
  const scale = scene.scale.width / NATIVE_WIDTH;
  noteScale(scene, scale);
  return scale;
}

const viewKeys = new WeakMap<Phaser.Scene, number>();

/** Generation of the current pointer transform. Compare with a value captured on pointerdown. */
export function renderScaleEpoch(scene: Phaser.Scene): number {
  noteScale(scene, scene.scale.width / NATIVE_WIDTH);
  return epochs.get(scene) ?? 0;
}

/** Record a new pointer transform. Called whenever the canvas resolution is read. */
function noteScale(scene: Phaser.Scene, scale: number): void {
  const previous = epochs.get(scene);
  if (previous === undefined) {
    epochs.set(scene, 0);
  } else if (viewKeys.get(scene) !== scale) {
    epochs.set(scene, previous + 1);
  }
  viewKeys.set(scene, scale);
}

/** Point a full-frame camera at a native position; the canvas resolution is applied on top. */
export function setNativeView(camera: Camera, x: number, y: number, zoom: number): void {
  views.set(camera, { x, y, zoom });
  const scale = renderScale(camera.scene);
  camera.setSize(NATIVE_WIDTH * scale, NATIVE_HEIGHT * scale);
  camera.setZoom(zoom * scale);
  camera.centerOn(x, y);
}

/** Show the whole native frame: 480x270 units, origin at the top left. */
export function showNativeFrame(camera: Camera): void {
  setNativeView(camera, NATIVE_WIDTH / 2, NATIVE_HEIGHT / 2, 1);
}

/** Add a second camera that shows the native frame, for a HUD above a zoomed world. */
export function addHudCamera(scene: Phaser.Scene): Camera {
  const camera = scene.cameras.add();
  showNativeFrame(camera);
  return camera;
}

/** Re-apply every camera's native view after the canvas resolution changed. */
export function refreshNativeViews(scene: Phaser.Scene): void {
  for (const camera of scene.cameras.cameras) {
    const view = views.get(camera);
    if (view) setNativeView(camera, view.x, view.y, view.zoom);
  }
}
