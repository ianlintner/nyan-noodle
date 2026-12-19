import Phaser from 'phaser';
import { NATIVE_HEIGHT, NATIVE_WIDTH, computeViewportFit } from './config';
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

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: 'game',
      width: NATIVE_WIDTH,
      height: NATIVE_HEIGHT,
      backgroundColor: PALETTE.nightBlue,
      pixelArt: true,
      roundPixels: true,
      antialias: false,
      scale: {
        mode: Phaser.Scale.NONE,
        zoom: computeViewportFit(
          window.innerWidth,
          window.innerHeight,
          window.devicePixelRatio || 1,
        ).zoom,
      },
      scene: sceneList(first),
    });

    const viewportSize = (): { width: number; height: number } => {
      const vv = window.visualViewport;
      return {
        width: Math.round(vv?.width ?? window.innerWidth),
        height: Math.round(vv?.height ?? window.innerHeight),
      };
    };
    let lastPortrait = computeViewportFit(
      viewportSize().width,
      viewportSize().height,
      window.devicePixelRatio || 1,
    ).portrait;

    /**
     * Prefer a whole number of device pixels per native pixel (at least one CSS pixel);
     * on a narrow portrait phone the exact fractional fit keeps every HUD pixel
     * reachable. The canvas is absolutely positioned so the remaining space is a true
     * letterbox rather than a stretched frame.
     */
    function applyFit(): void {
      const { width, height } = viewportSize();
      const fit = computeViewportFit(width, height, window.devicePixelRatio || 1);
      game.scale.setZoom(fit.zoom);
      const canvas = game.canvas;
      canvas.style.position = 'absolute';
      canvas.style.left = `${fit.left}px`;
      canvas.style.top = `${fit.top}px`;
      canvas.style.width = `${fit.width}px`;
      canvas.style.height = `${fit.height}px`;
      // setZoom() refreshes canvasBounds before CSS left/top change; sync after positioning
      // so pointer coordinates stay aligned after rotation or iOS Safari toolbar resizes.
      game.scale.updateBounds();
      requestAnimationFrame(() => game.scale.updateBounds());
      (window as unknown as { __nyanFit: typeof fit }).__nyanFit = fit;
      if (fit.portrait !== lastPortrait) {
        lastPortrait = fit.portrait;
        game.events.emit('viewport-orientation', fit.portrait);
      }
    }
    applyFit();
    window.addEventListener('resize', applyFit);
    window.addEventListener('orientationchange', applyFit);
    window.visualViewport?.addEventListener('resize', applyFit);
    window.visualViewport?.addEventListener('scroll', () => game.scale.updateBounds());

    // Test hook for e2e / debugging only.
    (window as unknown as { __nyan: Phaser.Game }).__nyan = game;
    (window as unknown as { __nyanSession: typeof session }).__nyanSession = session;
    (window as unknown as { __nyanAudio: typeof audio }).__nyanAudio = audio;
  }
}
