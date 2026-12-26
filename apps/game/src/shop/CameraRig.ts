import type Phaser from 'phaser';
import { NATIVE_HEIGHT, NATIVE_WIDTH } from '../config';
import { renderScale, renderScaleEpoch, setNativeView } from '../display/nativeView';

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

/** Largest integer zoom at which the whole map fits the native viewport. */
export function fitZoom(mapWidth: number, mapHeight: number): number {
  const fit = Math.min(Math.floor(NATIVE_WIDTH / mapWidth), Math.floor(NATIVE_HEIGHT / mapHeight));
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, fit));
}

/** Clamp a camera center so the map (or its centre, if smaller than the view) stays on screen. */
export function clampCenter(center: number, mapSize: number, viewSize: number, margin = 8): number {
  if (mapSize + margin * 2 <= viewSize) return mapSize / 2;
  const lo = viewSize / 2 - margin;
  const hi = mapSize - viewSize / 2 + margin;
  return Math.min(hi, Math.max(lo, center));
}

/** Integer-zoom pan/zoom controls for the main (world) camera. */
export class CameraRig {
  private cx: number;
  private cy: number;
  private level = MIN_ZOOM;
  private dragging = false;
  private readonly last = { x: 0, y: 0 };
  private dragEpoch = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private mapWidth: number,
    private mapHeight: number,
  ) {
    this.cx = mapWidth / 2;
    this.cy = mapHeight / 2;
    this.setZoom(fitZoom(mapWidth, mapHeight));
    this.bindInput();
  }

  /** Mouse-drag panning; build mode turns it off so clicks place furniture instead. */
  dragEnabled = true;

  /** The map grew (shop tier upgrade): recentre and refit the zoom. */
  resize(mapWidth: number, mapHeight: number): void {
    this.mapWidth = mapWidth;
    this.mapHeight = mapHeight;
    this.cx = mapWidth / 2;
    this.cy = mapHeight / 2;
    this.setZoom(fitZoom(mapWidth, mapHeight));
  }

  get zoom(): number {
    return this.level;
  }

  setZoom(zoom: number): void {
    this.level = Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom)));
    this.apply();
  }

  /** Pinch start cancels any drag already begun by the same pointers. */
  cancelDrag(): void {
    this.dragging = false;
  }

  pan(dx: number, dy: number): void {
    this.cx += dx;
    this.cy += dy;
    this.apply();
  }

  private apply(): void {
    const viewW = NATIVE_WIDTH / this.level;
    const viewH = NATIVE_HEIGHT / this.level;
    this.cx = clampCenter(this.cx, this.mapWidth, viewW);
    this.cy = clampCenter(this.cy, this.mapHeight, viewH);
    const camera = this.scene.cameras.main;
    setNativeView(camera, Math.round(this.cx), Math.round(this.cy), this.level);
  }

  private bindInput(): void {
    const kb = this.scene.input.keyboard;
    kb?.on('keydown', (e: KeyboardEvent) => {
      const step = 16;
      switch (e.key) {
        case '+':
        case '=':
          this.setZoom(this.zoom + 1);
          break;
        case '-':
        case '_':
          this.setZoom(this.zoom - 1);
          break;
        case 'ArrowLeft':
        case 'a':
          this.pan(-step, 0);
          break;
        case 'ArrowRight':
        case 'd':
          this.pan(step, 0);
          break;
        case 'ArrowUp':
        case 'w':
          this.pan(0, -step);
          break;
        case 'ArrowDown':
        case 's':
          this.pan(0, step);
          break;
      }
    });
    this.scene.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => {
      this.setZoom(this.zoom + (dy < 0 ? 1 : -1));
    });
    this.scene.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.dragging = this.dragEnabled;
      this.last.x = p.x / renderScale(this.scene);
      this.last.y = p.y / renderScale(this.scene);
      this.dragEpoch = renderScaleEpoch(this.scene);
    });
    this.scene.input.on('pointerup', () => {
      this.dragging = false;
    });
    this.scene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.dragging) return;
      const scale = renderScale(this.scene);
      const epoch = renderScaleEpoch(this.scene);
      if (epoch !== this.dragEpoch) {
        // The canvas resolution changed mid-drag. The pointer is still at the same native
        // place: rebase on it instead of turning the scale change into a camera jump.
        this.dragEpoch = epoch;
        this.last.x = p.x / scale;
        this.last.y = p.y / scale;
        return;
      }
      const dx = p.x / scale - this.last.x;
      const dy = p.y / scale - this.last.y;
      this.pan(-dx / this.zoom, -dy / this.zoom);
      this.last.x = p.x / scale;
      this.last.y = p.y / scale;
    });
  }
}
