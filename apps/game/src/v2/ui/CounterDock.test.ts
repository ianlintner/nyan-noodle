/** What the counter says, and whose bowl it says it for, have to come from one drawing. */
import type Phaser from 'phaser';
import { beforeAll, describe, expect, it } from 'vitest';
import type { LiveBridge } from '../meta/liveBridge';
import { installAuditHook, type UiSnapshot } from './audit';
import { createCounterDock } from './CounterDock';
import { counterOptsFor } from './counterLayout';
import { drawnText } from './text';

type Day = NonNullable<ReturnType<LiveBridge['getState']>['day']>;

const ROUTINE = 1;
const STARRED = 4;

/** A display object that keeps its text and visibility; every other call just returns it. */
const displayObject = (text = ''): unknown => {
  const props: Record<string, unknown> = {
    x: 0,
    y: 0,
    text,
    visible: true,
    input: null,
    parentContainer: null,
  };
  const self: unknown = new Proxy(props, {
    get: (_target, key: string) =>
      key in props
        ? props[key]
        : (value: unknown) => {
            if (key === 'setText') props.text = value;
            if (key === 'setVisible') props.visible = value;
            return self;
          },
  });
  return self;
};
const scene = {
  add: {
    graphics: () => displayObject(),
    container: () => displayObject(),
    nineslice: () => displayObject(),
    bitmapText: (_x: number, _y: number, _font: string, text: string) => displayObject(text),
  },
  registry: { get: () => ({}) },
} as unknown as Phaser.Scene;
const bridge = { getState: () => ({ day: null }) } as unknown as LiveBridge;

/** Two cats wait, the staff cooks broth and noodles, and one of the cats has the focus. */
const focusOn = (focusCatId: number | null): Day =>
  ({
    phase: 'lull',
    cats: [
      { id: ROUTINE, seat: 0, regularIndex: null, requiredToppings: ['corn'] },
      { id: STARRED, seat: 3, regularIndex: null, requiredToppings: ['egg'] },
    ],
    counter: { focusCatId, broth: null, noodleScore: null },
    stations: [
      { staffId: 1, role: 'broth', pepCooldownUntilTick: 0 },
      { staffId: 2, role: 'noodles', pepCooldownUntilTick: 0 },
    ],
    events: [],
  }) as unknown as Day;

describe('the counter and the seat it is drawn for', () => {
  beforeAll(() => installAuditHook(() => true));
  const dock = createCounterDock(scene, bridge, { x: 0, y: 0, w: 220, h: 96 });
  const draw = (day: Day): void =>
    dock.sync(
      counterOptsFor({ manualServe: true, day, tick: 0 }, (cat) => cat.id === STARRED),
      day,
    );
  const seen = () => ({
    seat: (window as unknown as { __nyanUi: { snapshot: () => UiSnapshot } }).__nyanUi.snapshot()
      .counterSeat,
    pot: drawnText('counter.pot.label'),
    basket: drawnText('counter.basket.label'),
  });
  const starred = { seat: 3, pot: 'POT', basket: 'NDL' };
  const routine = { seat: 0, pot: 'AUTO', basket: 'AUTO' };

  it('changes the seat and the labels in the same drawing', () => {
    draw(focusOn(STARRED));
    expect(seen()).toEqual(starred);
    draw(focusOn(ROUTINE));
    expect(seen()).toEqual(routine);
    draw(focusOn(STARRED));
    expect(seen()).toEqual(starred);
  });

  it('keeps both while the day runs ahead of the screen', () => {
    const day = focusOn(STARRED);
    draw(day);
    (day.counter as { focusCatId: number }).focusCatId = ROUTINE;
    expect(seen()).toEqual(starred);
    draw(day);
    expect(seen()).toEqual(routine);
  });

  it('names no seat when nobody has the focus', () => {
    draw(focusOn(null));
    expect(seen().seat).toBeNull();
  });
});
