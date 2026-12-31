import Phaser from 'phaser';
import { PALETTE_V2 } from '../../theme/paletteV2';
import { readV2Flags, hasExplicitRoomParam, type V2Flags } from './flag';
import { computeViewport, type Insets, type ViewportModel } from './viewport';
import { WorldScene } from '../world/WorldScene';
import { UiScene } from '../ui/UiScene';
import { installAuditHook, syncAuditViewport } from '../ui/audit';
import { drawnText, drawnVisible } from '../ui/text';
import { KitGalleryScene } from '../ui/kit/KitGalleryScene';
import { isReducedMotion } from '../ui/kit/motion';
import { LiveBridge } from '../meta/liveBridge';
import { createSaveV2Store } from '../meta/saveV2';

type V2Hook = {
  sceneStarts: number;
  cameraZoom: () => number;
  cameraScroll: () => { x: number; y: number };
  uiCamera: () => { zoom: number; scrollX: number; scrollY: number; active: string[] };
  viewport: () => ViewportModel;
  /** G1.3 wires audit sync here without G1.1 importing audit.ts. */
  onResize?: (vp: ViewportModel) => void;
  bridgeState?: () => ReturnType<LiveBridge['getDebugState']>;
  /** G3.2 test hook: stamped command log for e2e tap assertions. */
  bridgeCommands?: () => ReturnType<LiveBridge['getRunSnapshot']>['commandLog'];
  /** G3.2 test hook: drive the accumulator deterministically in e2e. */
  bridgeAdvance?: (deltaMs: number) => void;
  /** Exact string on the live BitmapText object (not the audit registry). */
  drawnText?: (id: string) => string | undefined;
  /** Visibility flag on the actual BitmapText object. */
  drawnVisible?: (id: string) => boolean;
  /** Inspect native geometry separately from display scale on responsive frames. */
  drawnSlices: () => Array<{
    skin: string;
    x: number;
    y: number;
    w: number;
    h: number;
    scaleX: number;
    scaleY: number;
  }>;
  /** Test hook: pin the sim tick budget so slow headless frames don't cut it. */
  bridgeSetTickBudget?: (n: number) => void;
  /** Settled wallet and report, for HUD double-count regressions. */
  bridgeWallet?: () => {
    coins: number;
    reputation: number;
    reportCoins: number;
    reportStars: number;
  };
  /** Drawn visibility of the counter widgets, for layout-change assertions. */
  counterVisibility?: (id: string) => boolean;
};

const queryInsets = (search: string): Partial<Insets> => {
  const q = new URLSearchParams(search);
  const read = (key: string): number | undefined => {
    const value = q.get(key);
    if (value === null || !Number.isFinite(Number(value))) return undefined;
    return Math.max(0, Number(value));
  };
  return {
    top: read('safeTop'),
    right: read('safeRight'),
    bottom: read('safeBottom'),
    left: read('safeLeft'),
  };
};

/** CSS-var/env probe merged with deterministic ?safe* query overrides. */
export function readSafeInsets(probe: HTMLElement, search = window.location.search): Insets {
  const style = getComputedStyle(probe);
  const pad = (side: string): number => parseFloat(style.getPropertyValue(`padding-${side}`)) || 0;
  const q = queryInsets(search);
  return {
    top: Math.max(pad('top'), q.top ?? 0),
    right: Math.max(pad('right'), q.right ?? 0),
    bottom: Math.max(pad('bottom'), q.bottom ?? 0),
    left: Math.max(pad('left'), q.left ?? 0),
  };
}

function makeProbe(): HTMLElement {
  const probe = document.createElement('div');
  probe.id = 'nyan-safe-probe';
  Object.assign(probe.style, {
    position: 'fixed',
    width: '0px',
    height: '0px',
    visibility: 'hidden',
    pointerEvents: 'none',
    padding:
      'var(--nyan-safe-top, env(safe-area-inset-top, 0px)) var(--nyan-safe-right, env(safe-area-inset-right, 0px)) var(--nyan-safe-bottom, env(safe-area-inset-bottom, 0px)) var(--nyan-safe-left, env(safe-area-inset-left, 0px))',
  });
  document.body.appendChild(probe);
  return probe;
}

const viewportSize = (): { w: number; h: number } => ({
  w: Math.round(window.visualViewport?.width ?? window.innerWidth),
  h: Math.round(window.visualViewport?.height ?? window.innerHeight),
});

function makeViewport(
  flags: V2Flags,
  safe: Insets,
  observed?: { w: number; h: number },
): ViewportModel {
  const size = viewportSize();
  return computeViewport(
    size.w,
    size.h,
    window.devicePixelRatio || 1,
    safe,
    { quality: flags.quality, largeUi: flags.largeUi, leftHanded: flags.leftHanded },
    observed,
  );
}

/** Boots the v2 full-bleed device-pixel shell. Never touches the classic session. */
export async function bootV2(): Promise<void> {
  const flags = readV2Flags();
  const previewRoom = hasExplicitRoomParam(window.location.search) ? flags.room : undefined;
  const bridge = flags.scene === 'world' ? new LiveBridge(flags, { previewRoom }) : undefined;
  // Attach the v2 save store before the user can start a day. Storage can be
  // denied or hold a malformed save; either way boot continues in memory.
  // An explicit ?room= preview is ephemeral: it never reads or writes saves.
  if (bridge && !previewRoom)
    try {
      await bridge.attachStore(createSaveV2Store());
    } catch {
      /* fall back to the default in-memory save; never stall boot */
    }
  const host = document.getElementById('game');
  if (!host) throw new Error('#game host missing');
  Object.assign(host.style, { position: 'fixed', inset: '0' });

  const probe = makeProbe();
  const safe = readSafeInsets(probe);
  let vp = makeViewport(flags, safe);
  installAuditHook(() => isReducedMotion((q) => window.matchMedia(q), flags));
  syncAuditViewport(vp);
  // Debug hooks: in kit mode there is no world/ui scene, so fall back to the
  // camera of whichever scene is actually active.
  const mainCamera = () =>
    (game.scene.getScene('world') ?? game.scene.getScenes(true)[0])?.cameras.main ?? {
      zoom: 1,
      scrollX: 0,
      scrollY: 0,
    };
  const hook: V2Hook = {
    sceneStarts: 0,
    cameraZoom: () => mainCamera().zoom,
    cameraScroll: () => {
      const cam = mainCamera();
      return { x: cam.scrollX, y: cam.scrollY };
    },
    uiCamera: () => {
      const cam = game.scene.getScene('ui')?.cameras.main ?? mainCamera();
      return {
        zoom: cam.zoom,
        scrollX: cam.scrollX,
        scrollY: cam.scrollY,
        active: game.scene.getScenes(true).map((s) => (s as { scene: { key: string } }).scene.key),
      };
    },
    viewport: () => vp,
    bridgeState: bridge ? () => bridge.getDebugState() : undefined,
    bridgeCommands: bridge ? () => bridge.getRunSnapshot().commandLog : undefined,
    bridgeAdvance: bridge ? (ms) => bridge.advance(ms) : undefined,
    drawnText: (id) => drawnText(id),
    drawnVisible: (id) => drawnVisible(id),
    drawnSlices: () => {
      const objects = game.scene.getScene('ui')?.children.getChildren() ?? [];
      return objects
        .filter((o) => !('visible' in o) || o.visible)
        .flatMap((o) => (o instanceof Phaser.GameObjects.Container ? o.list : [o]))
        .flatMap((o) => {
          if (!(o instanceof Phaser.GameObjects.NineSlice) || !o.visible) return [];
          const { x, y, width: w, height: h, scaleX, scaleY, parentContainer: parent } = o;
          return [
            {
              skin: o.frame.name === '__BASE' ? o.texture.key : String(o.frame.name),
              x: x + (parent?.x ?? 0),
              y: y + (parent?.y ?? 0),
              w,
              h,
              scaleX,
              scaleY,
            },
          ];
        });
    },
    bridgeSetTickBudget: bridge ? (n) => bridge.setTickBudget(n) : undefined,
    bridgeWallet: bridge
      ? () => {
          const s = bridge.getState();
          const e = s.save.state.economy;
          return {
            coins: e.fishCoins,
            reputation: e.reputation,
            reportCoins: (s.lastReport?.revenue ?? 0) + (s.lastReport?.tips ?? 0),
            reportStars: s.lastReport?.reputationDelta ?? 0,
          };
        }
      : undefined,
  };
  (window as unknown as { __nyanV2: V2Hook }).__nyanV2 = hook;

  const scenes = flags.scene === 'kit' ? [KitGalleryScene] : [WorldScene, UiScene];
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: vp.devW,
    height: vp.devH,
    backgroundColor: PALETTE_V2.nightDeep,
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    scale: { mode: Phaser.Scale.NONE, zoom: 1 / vp.effDpr },
    scene: scenes,
  });
  game.registry.set('v2Viewport', vp);
  game.registry.set('v2Flags', flags);
  if (bridge) game.registry.set('v2Bridge', bridge);

  const applyCanvasStyle = (): void => {
    // Scale.NONE never writes canvas styles: pin the CSS box to the visual
    // viewport, not to 100% of #game, or fractional-DPR sizes drift and crop.
    game.canvas.style.width = `${vp.cssW}px`;
    game.canvas.style.height = `${vp.cssH}px`;
    game.canvas.style.display = 'block';
    game.canvas.style.imageRendering =
      vp.quality === 'low' || vp.effDpr !== vp.dpr ? 'pixelated' : 'auto';
    // updateBounds() reads getBoundingClientRect(); refresh after CSS changes so
    // pointer coordinates stay aligned after rotation.
    game.scale.updateBounds();
  };
  applyCanvasStyle();

  const relayout = (observed?: { w: number; h: number }): void => {
    const next = makeViewport(flags, readSafeInsets(probe), observed);
    vp = next;
    syncAuditViewport(next);
    game.registry.set('v2Viewport', next);
    game.scale.resize(next.devW, next.devH);
    game.scale.setZoom(1 / next.effDpr);
    applyCanvasStyle();
    game.scene.getScenes(true).forEach((scene) => {
      (scene as { onViewportChange?: (v: ViewportModel) => void }).onViewportChange?.(next);
    });
    hook.onResize?.(next);
  };

  let timer: number | undefined;
  const schedule = (observed?: { w: number; h: number }): void => {
    if (timer !== undefined) window.clearTimeout(timer);
    timer = window.setTimeout(() => relayout(observed), 60);
  };

  const observer = new ResizeObserver((entries) => {
    const entry = entries[0];
    if (!entry) return;
    // Only trust devicePixelContentBoxSize when the CSS box still matches the
    // visual viewport; pinch zoom / toolbar shifts must fall back to cssW * dpr.
    const size = viewportSize();
    const dev = entry.devicePixelContentBoxSize?.[0];
    // Headless/emulated DPR can surface CSS pixels in devicePixelContentBoxSize;
    // only accept an observed size that agrees with css * dpr, else fall back.
    const sizeMatchesDpr =
      dev !== undefined &&
      Math.abs(dev.inlineSize - size.w * window.devicePixelRatio) <= 1 &&
      Math.abs(dev.blockSize - size.h * window.devicePixelRatio) <= 1;
    const observed =
      Math.round(entry.contentRect.width) === size.w &&
      Math.round(entry.contentRect.height) === size.h &&
      sizeMatchesDpr
        ? { w: dev!.inlineSize, h: dev!.blockSize }
        : undefined;
    schedule(observed);
  });
  // Some WebKit versions reject the optional box synchronously. Keep the
  // resize and rotation listeners alive, using the CSS × DPR fallback above.
  try {
    observer.observe(host, { box: 'device-pixel-content-box' });
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    observer.observe(host);
  }

  const onResize = (): void => schedule();
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);
  window.visualViewport?.addEventListener('resize', onResize);
}
