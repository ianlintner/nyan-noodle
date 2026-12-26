/** Frame rate below which the game gives up some sharpness. Low-power displays run at 30. */
const MIN_FPS = 24;
/** Slow for this long in a row before acting, so one hitch or a scene load changes nothing. */
const SLOW_WINDOWS = 3;
const WINDOW_MS = 1000;

/**
 * Notices a machine that cannot draw the current canvas size fast enough, such as a browser
 * without graphics acceleration on a 4K screen. Feed it one timestamp per frame.
 */
export class FrameGuard {
  private last = -1;
  private start = 0;
  private frames = 0;
  private slow = 0;

  /** True once when the game has been slow for several seconds; it then starts counting again. */
  tick(now: number): boolean {
    const gap = this.last < 0 ? Infinity : now - this.last;
    this.last = now;
    // A long gap is a hidden tab or a blocked page, not slow drawing.
    if (gap > WINDOW_MS) {
      this.start = now;
      this.frames = 0;
      this.slow = 0;
      return false;
    }
    this.frames += 1;
    const elapsed = now - this.start;
    if (elapsed < WINDOW_MS) return false;
    this.slow = (this.frames * 1000) / elapsed < MIN_FPS ? this.slow + 1 : 0;
    this.start = now;
    this.frames = 0;
    if (this.slow < SLOW_WINDOWS) return false;
    this.slow = 0;
    return true;
  }
}

/** Names browsers report when no graphics chip is used and the processor draws every pixel. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

/** True when WebGL is missing or drawn by the processor, where canvas size decides the speed. */
export function drawsInSoftware(): boolean {
  const gl = document.createElement('canvas').getContext('webgl');
  if (!gl) return true;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return SOFTWARE.test(name);
}
