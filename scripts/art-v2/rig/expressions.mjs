// Expression overlays: 12x8, drawn to sit over a 32x48 cat face.
import { CanvasV2 } from '../canvas.mjs';

export function stampExpression(c, expr, ox = 0, oy = 0) {
  const put = (x, y, token) => c.set(ox + x, oy + y, token);
  const rect = (x, y, w, h, token) => c.rect(ox + x, oy + y, w, h, token);
  if (expr === 'blink') {
    rect(1, 2, 3, 1, 'ink');
    rect(8, 2, 3, 1, 'ink');
  } else if (expr === 'happy') {
    rect(1, 1, 1, 2, 'ink');
    rect(2, 3, 2, 1, 'ink');
    rect(4, 1, 1, 2, 'ink');
    rect(8, 1, 1, 2, 'ink');
    rect(9, 3, 2, 1, 'ink');
    rect(11, 1, 1, 2, 'ink');
    rect(5, 6, 3, 1, 'crimsonDeep');
    put(3, 6, 'sakura');
    put(9, 6, 'sakura');
  } else if (expr === 'sleepy') {
    rect(1, 2, 3, 1, 'ink');
    rect(8, 2, 3, 1, 'ink');
    put(5, 6, 'ink');
    rect(4, 7, 3, 1, 'lavenderSleep');
  } else {
    // neutral
    rect(1, 1, 3, 4, 'ink');
    rect(8, 1, 3, 4, 'ink');
    put(2, 1, 'steamWhite');
    put(9, 1, 'steamWhite');
    put(5, 6, 'sakura');
  }
  return c;
}

export function expressionFrames() {
  return ['neutral', 'blink', 'happy', 'sleepy'].map((expr) => {
    const c = new CanvasV2(12, 8);
    stampExpression(c, expr);
    return { key: `expr/${expr}`, image: c.toImage() };
  });
}
