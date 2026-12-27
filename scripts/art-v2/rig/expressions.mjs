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
  } else if (expr === 'love') {
    // Heart-shaped eyes with a blush line; distinct from happy's ^ eyes.
    c.bitmap(ox + 1, oy + 1, ['.p.p.', 'ppppp', '.ppp.', '..p..'], { p: 'sakura' });
    c.bitmap(ox + 7, oy + 1, ['.p.p.', 'ppppp', '.ppp.', '..p..'], { p: 'sakura' });
    rect(4, 6, 4, 1, 'crimsonDeep');
  } else if (expr === 'surprised') {
    // Wide round eyes, raised brows and an open 'o' mouth.
    rect(1, 1, 4, 4, 'ink');
    rect(7, 1, 4, 4, 'ink');
    put(2, 2, 'steamWhite');
    put(8, 2, 'steamWhite');
    put(1, 0, 'charcoalFur');
    put(10, 0, 'charcoalFur');
    rect(5, 6, 2, 2, 'ink');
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
  return ['neutral', 'blink', 'happy', 'sleepy', 'love', 'surprised'].map((expr) => {
    const c = new CanvasV2(12, 8);
    stampExpression(c, expr);
    return { key: `expr/${expr}`, image: c.toImage() };
  });
}
