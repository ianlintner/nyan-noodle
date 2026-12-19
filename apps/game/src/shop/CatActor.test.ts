import { describe, expect, it } from 'vitest';
import { CatActor } from './CatActor';
import type { Cell } from './layout';

/** Minimal stand-in for a Phaser sprite: records render position and depth. */
class ShapeMock {
  width = 0;
  height = 0;
  constructor(
    public x = 0,
    public y = 0,
  ) {}
  depth = 0;
  destroyed = false;
  anims = { timeScale: 1 };
  setPosition(x: number, y: number): this {
    this.x = x;
    this.y = y;
    return this;
  }
  setDepth(d: number): this {
    this.depth = d;
    return this;
  }
  setOrigin(): this {
    return this;
  }
  play(): this {
    return this;
  }
  destroy(): void {
    this.destroyed = true;
  }
}

class SpriteMock extends ShapeMock {
  constructor(x?: number, y?: number) {
    super(x, y);
  }
}

const noRegister = (): void => {};

function actorAt(cell: Cell): CatActor {
  const localShadow = new ShapeMock();
  const localScene = {
    add: {
      sprite: (x?: number, y?: number) => new SpriteMock(x, y),
      ellipse: (x: number, y: number, w: number, h: number) => {
        localShadow.width = w;
        localShadow.height = h;
        return localShadow.setPosition(x, y);
      },
    },
  } as never;
  return new CatActor(localScene, 'tabby', null, cell, noRegister);
}

describe('CatActor.cell', () => {
  it('reports the stool row, not the row below, while seated (SIT_DROP is render-only)', () => {
    const actor = actorAt({ tx: 1, ty: 2 });
    actor.sit({ tx: 1, ty: 2 }, 'down');
    expect(actor.isSeated).toBe(true);
    // The sprite is drawn SIT_DROP px lower, but the logical cell is unchanged.
    expect(actor.cell).toEqual({ tx: 1, ty: 2 });
  });

  it('reports the feet cell while walking', () => {
    const actor = actorAt({ tx: 0, ty: 0 });
    expect(actor.cell).toEqual({ tx: 0, ty: 0 });
  });
});

describe('CatActor contact shadow', () => {
  it('is registered, follows the feet while walking or sitting, and sits below the sprite', () => {
    const registered: unknown[] = [];
    const localShadow = new ShapeMock();
    const localScene = {
      add: {
        sprite: (x?: number, y?: number) => new SpriteMock(x, y),
        ellipse: (x: number, y: number, w: number, h: number) => {
          localShadow.width = w;
          localShadow.height = h;
          return localShadow.setPosition(x, y);
        },
      },
    } as never;
    const actor = new CatActor(localScene, 'tabby', null, { tx: 1, ty: 2 }, (o) =>
      registered.push(o),
    );
    expect(registered).toContain(localShadow);
    // Constructor args position/size the ellipse like Phaser's add.ellipse.
    expect(localShadow.x).toBe(24);
    expect(localShadow.y).toBe(48);
    expect([localShadow.width, localShadow.height]).toEqual([14, 5]);
    expect(localShadow.x).toBe(actor.sprite.x);
    expect(localShadow.y).toBe(actor.sprite.y + 2);
    expect(localShadow.depth).toBe(actor.sprite.depth - 0.05);

    actor.walkTo([
      { tx: 1, ty: 2 },
      { tx: 2, ty: 2 },
    ]);
    actor.update(100);
    expect(localShadow.x).toBe(actor.sprite.x);
    expect(localShadow.y).toBe(actor.sprite.y + 2);
    expect(localShadow.depth).toBe(actor.sprite.depth - 0.05);

    actor.sit({ tx: 2, ty: 2 }, 'down');
    expect(localShadow.x).toBe(actor.sprite.x);
    expect(localShadow.y).toBe((actor.cell.ty + 1) * 16 - 2 + 2);
    expect(localShadow.depth).toBe(actor.sprite.depth - 0.05);

    actor.destroy();
    expect(localShadow.destroyed).toBe(true);
  });
});

describe('CatActor fractional movement', () => {
  it('accumulates sub-pixel movement across frames instead of rounding it away', () => {
    const actor = actorAt({ tx: 0, ty: 0 });
    const startX = actor.x; // cellCenterX(0) = 8
    // Walk two tiles right. At a high refresh rate the per-frame budget is < 1px.
    actor.walkTo([
      { tx: 0, ty: 0 },
      { tx: 2, ty: 0 },
    ]);
    actor.update(1); // ~0.048px budget
    const afterOne = actor.x;
    expect(afterOne).toBeGreaterThan(startX);
    actor.update(1); // another ~0.048px must accumulate, not reset
    expect(actor.x).toBeGreaterThan(afterOne);
    // The render position is rounded, but the true position keeps sub-pixel precision.
    expect(actor.sprite.x).toBe(Math.round(actor.x));
  });
});
