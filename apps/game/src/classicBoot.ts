import Phaser from 'phaser';
import {
  MAX_RENDER_SCALE,
  MIN_RENDER_SCALE,
  NATIVE_HEIGHT,
  NATIVE_WIDTH,
  PREP_PORTRAIT_HEIGHT,
  PREP_PORTRAIT_WIDTH,
  computeViewportFit,
  type ViewportFit,
} from './config';
import { FrameGuard, drawsInSoftware } from './display/frameGuard';
import { bindFullscreenKey } from './display/fullscreen';
import { NativeViewPlugin } from './display/nativeViewPlugin';
import { PALETTE } from './theme/palette';
import { BootScene } from './scenes/BootScene';
import { ShopScene } from './shop/ShopScene';
import { ServiceScene } from './service/ServiceScene';
import { TitleScene } from './meta/TitleScene';
import { PrepScene } from './meta/PrepScene';
import { ReportScene } from './meta/ReportScene';
import { UpgradeScene } from './meta/UpgradeScene';
import { RegularsScene } from './meta/RegularsScene';
import { MilestoneScene } from './meta/MilestoneScene';
import { session } from './meta/session';
import { audio } from './audio/manager';
import { loadAudioSettings } from './audio/controller';
import { PauseOverlayScene } from './audio/pause';
import { exposeCoachApi } from './meta/coach';

export function bootClassic(): void {
  // Saved preferences must be applied before any settings UI or audible output exists: a first
  // gesture during the read must not start audio with default (unmuted) settings. The
  // AudioContext itself is still created lazily inside the gesture handler below.
  void Promise.all([loadAudioSettings(), session.coach.ready()]).then(() => {
    exposeCoachApi(session.coach);
    boot();
  });

  function boot(): void {
    /** Browser autoplay policy: an AudioContext may only start inside a real user gesture. */
    function unlockAudio(): void {
      void audio.unlock();
      audio.startMusic();
    }
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });
    // UI click for every Phaser pointer-up; panel controls rely on this single click source.
    window.addEventListener('pointerdown', () => audio.play('click'));

    // `?scene=shop|service|boot|title|prep|report|upgrades|regulars` boots straight into that scene
    // (e2e / shots). With no param the game opens on the title screen.
    const requested = new URLSearchParams(window.location.search).get('scene');

    const meta = [TitleScene, PrepScene, ReportScene, UpgradeScene, RegularsScene, MilestoneScene];

    /**
     * Direct URLs into prep/report/upgrades/regulars need a live session; booting straight into one
     * with no session makes `session.state` throw "No game in progress". Redirect those to the title
     * screen, which loads or creates the session before the day-loop scenes can run.
     */
    const DIRECT_META = new Set(['prep', 'report', 'upgrades', 'regulars', 'milestone']);
    const first = requested && DIRECT_META.has(requested) ? 'title' : requested;

    /** The first scene in the list starts first; the rest stay registered for scene.start(). */
    function sceneList(firstScene: string | null): Phaser.Types.Scenes.SceneType[] {
      const all: Record<string, Phaser.Types.Scenes.SceneType> = {
        shop: ShopScene,
        service: ServiceScene,
        boot: BootScene,
        title: TitleScene,
        prep: PrepScene,
        report: ReportScene,
        upgrades: UpgradeScene,
        regulars: RegularsScene,
        milestone: MilestoneScene,
      };
      const start = (firstScene && all[firstScene]) || TitleScene;
      // The pause overlay is registered but never the start scene; it is launched on demand.
      return [
        start,
        ...[BootScene, ShopScene, ServiceScene, ...meta].filter((s) => s !== start),
        PauseOverlayScene,
      ];
    }

    const viewportSize = (): { width: number; height: number } => {
      const vv = window.visualViewport;
      return {
        width: Math.round(vv?.width ?? window.innerWidth),
        height: Math.round(vv?.height ?? window.innerHeight),
      };
    };
    // Without a graphics chip every extra pixel costs frame rate, so draw as few as possible.
    // `?sharp=full` keeps every pixel anyway, for tests that run on such a machine.
    const keepSharp = new URLSearchParams(window.location.search).get('sharp') === 'full';
    let maxScale = !keepSharp && drawsInSoftware() ? 1 : MAX_RENDER_SCALE;
    /** Classic Prep only: the tall frame while Prep is showing in portrait. */
    let prepPortrait = false;
    const currentDims = (): { width: number; height: number } =>
      prepPortrait
        ? { width: PREP_PORTRAIT_WIDTH, height: PREP_PORTRAIT_HEIGHT }
        : { width: NATIVE_WIDTH, height: NATIVE_HEIGHT };
    const currentFit = (): ViewportFit => {
      const { width, height } = viewportSize();
      const dims = currentDims();
      return computeViewportFit(
        width,
        height,
        window.devicePixelRatio || 1,
        maxScale,
        dims.width,
        dims.height,
      );
    };
    let fit = currentFit();
    let lastPortrait = fit.portrait;
    const refitForPrep = (portrait: boolean): void => {
      if (portrait === prepPortrait) return;
      prepPortrait = portrait;
      applyFit();
    };
    (window as unknown as { __nyanSetPrepPortrait: typeof refitForPrep }).__nyanSetPrepPortrait =
      refitForPrep;

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: 'game',
      width: NATIVE_WIDTH * fit.renderScale,
      height: NATIVE_HEIGHT * fit.renderScale,
      backgroundColor: PALETTE.nightBlue,
      pixelArt: true,
      roundPixels: true,
      antialias: false,
      scale: { mode: Phaser.Scale.NONE, zoom: fit.zoom / fit.renderScale },
      plugins: { scene: [{ key: 'NativeView', plugin: NativeViewPlugin }] },
      scene: sceneList(first),
    });

    /** Phaser maps the pointer with these; both must follow every change of the canvas box. */
    function syncPointer(): void {
      const { scale } = game;
      scale.updateBounds();
      const { width, height } = scale.canvasBounds;
      if (width > 0 && height > 0)
        scale.displayScale.set(scale.width / width, scale.height / height);
    }

    /**
     * Fill the window with the native frame and draw it at the display's resolution. The canvas
     * is absolutely positioned so the remaining space is a true letterbox rather than a
     * stretched frame.
     */
    function applyFit(): void {
      fit = currentFit();
      const dims = currentDims();
      const width = dims.width * fit.renderScale;
      const height = dims.height * fit.renderScale;
      game.scale.setZoom(fit.zoom / fit.renderScale);
      if (game.scale.width !== width || game.scale.height !== height)
        game.scale.resize(width, height);
      const canvas = game.canvas;
      canvas.style.position = 'absolute';
      canvas.style.left = `${fit.left}px`;
      canvas.style.top = `${fit.top}px`;
      canvas.style.width = `${fit.width}px`;
      canvas.style.height = `${fit.height}px`;
      // The page's nearest-pixel rule is right for large blocks, but would drop or double rows
      // when a canvas about as fine as the display is scaled a little.
      const blocks = (fit.zoom * fit.dpr) / fit.renderScale;
      canvas.style.imageRendering = fit.integer || blocks >= 2 ? '' : 'auto';
      // setZoom() refreshes canvasBounds before CSS left/top change; sync after positioning
      // so pointer coordinates stay aligned after rotation or iOS Safari toolbar resizes.
      syncPointer();
      requestAnimationFrame(syncPointer);
      (window as unknown as { __nyanFit: typeof fit }).__nyanFit = fit;
      if (fit.portrait !== lastPortrait) {
        lastPortrait = fit.portrait;
        game.events.emit('viewport-orientation', fit.portrait);
      }
    }
    /**
     * Once per frame: refit when the window moved to a display with another pixel ratio (browsers
     * do not reliably send a resize for that), and draw fewer pixels on a machine that has been
     * slow for seconds.
     */
    const guard = new FrameGuard(document);
    function onFrame(): void {
      if ((window.devicePixelRatio || 1) !== fit.dpr) applyFit();
      if (
        keepSharp ||
        !guard.tick(performance.now(), document.visibilityState !== 'hidden') ||
        fit.renderScale <= MIN_RENDER_SCALE
      )
        return;
      maxScale = Math.max(MIN_RENDER_SCALE, Math.ceil(fit.renderScale / 2));
      applyFit();
    }
    applyFit();
    game.events.on(Phaser.Core.Events.POST_STEP, onFrame);
    bindFullscreenKey();
    window.addEventListener('resize', applyFit);
    window.addEventListener('orientationchange', applyFit);
    document.addEventListener('fullscreenchange', applyFit);
    window.visualViewport?.addEventListener('resize', applyFit);
    window.visualViewport?.addEventListener('scroll', () => game.scale.updateBounds());

    // Test hook for e2e / debugging only.
    (window as unknown as { __nyan: Phaser.Game }).__nyan = game;
    (window as unknown as { __nyanSession: typeof session }).__nyanSession = session;
    (window as unknown as { __nyanAudio: typeof audio }).__nyanAudio = audio;
  }
}
