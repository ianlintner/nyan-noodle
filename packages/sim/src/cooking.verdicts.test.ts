import { describe, expect, it } from 'vitest';
import { MIN_ACCEPT_QUALITY, scoreBowl, settleBowl, tipForQuality, weakestStep } from './cooking';
import type { CookMeasurements } from './cooking';

const perfect = (over: Partial<CookMeasurements> = {}): CookMeasurements => ({
  broth: { inBandFraction: 1.0, overheated: false },
  noodles: { requested: 'default', stoppedAt: 0.62 },
  toppings: { applied: ['nori', 'scallion'] },
  ...over,
});

const goodRest = {
  noodles: { requested: 'default' as const, stoppedAt: 0.62 },
  toppings: { applied: ['nori', 'scallion'] },
};

describe('per-verdict caps', () => {
  it('names the step whose verdict actually limited the bowl over a lower-scoring step', () => {
    // Lukewarm broth is the ruined-broth cap (55) and is the only step limiting
    // this bowl; the noodles and toppings are perfect, so the label names Broth.
    const brothBound = scoreBowl('shoyu', [], {
      broth: { inBandFraction: 0.7, overheated: false },
      noodles: { requested: 'default', stoppedAt: 0.62 },
      toppings: { applied: ['nori', 'scallion'] },
    });
    expect(brothBound.quality).toBe(55);
    expect(weakestStep(brothBound).label).toBe('Broth: lukewarm');

    // A raw noodle (0) caps at 55 even with a perfect broth.
    const noodleBound = scoreBowl('shoyu', [], {
      broth: { inBandFraction: 1, overheated: false },
      noodles: { requested: 'default', stoppedAt: 0.1 },
      toppings: { applied: ['nori', 'scallion'] },
    });
    expect(noodleBound.quality).toBe(55);
    expect(weakestStep(noodleBound).label).toBe('Noodles: raw');

    // Two imperfect steps tying at the 78 ceiling (undercooked noodles +
    // a wrong-order topping pass) name the lower-fraction step.
    const tied = scoreBowl('shoyu', [], {
      broth: { inBandFraction: 1, overheated: false },
      noodles: { requested: 'default', stoppedAt: 0.5 },
      toppings: { applied: ['scallion', 'nori'] },
    });
    expect(tied.quality).toBe(78);
    expect(weakestStep(tied).label).toBe('Noodles: undercooked');
  });

  it('a near-target bowl keeps the top payout bands when every verdict is perfect', () => {
    // A hand-played stop lands inside the perfect window, not on the exact
    // target: 0.63 is 0.01 off the default target (verdict still 'perfect').
    const nearTargetMeasure: CookMeasurements = {
      ...perfect(),
      noodles: { requested: 'default', stoppedAt: 0.63 },
    };
    const nearTarget = scoreBowl('shoyu', [], nearTargetMeasure);
    expect(nearTarget.noodles.detail).toBe('perfect');
    expect(nearTarget.quality).toBeGreaterThanOrEqual(90);
    const paid = settleBowl('shoyu', [], 13, nearTargetMeasure, 1, 2, 10);
    expect(paid.tip).toBeGreaterThanOrEqual(tipForQuality(95, 13));
    expect(paid.reputationDelta).toBe(0.05);
    expect(paid.weakest.label).toBe('Noodles: perfect');

    // A 0.9 in-band broth is also verdict 'perfect' and must not be capped.
    const brothNearMax = scoreBowl('shoyu', [], {
      ...perfect(),
      broth: { inBandFraction: 0.9, overheated: false },
    });
    expect(brothNearMax.broth.detail).toBe('perfect');
    expect(brothNearMax.quality).toBeGreaterThanOrEqual(90);
    expect(weakestStep(brothNearMax).label).toBe('Broth: perfect');
  });

  it('a near-target noodle stop is uncapped but a genuinely off stop is still capped', () => {
    const nearTarget = scoreBowl('shoyu', [], {
      ...perfect(),
      noodles: { requested: 'default', stoppedAt: 0.63 },
    });
    expect(nearTarget.noodles.detail).toBe('perfect');
    expect(nearTarget.quality).toBeGreaterThanOrEqual(90);
    // 0.63 is 0.01 off target -> noodle fraction 0.9667, so the weighted score
    // is ~99; the old fraction<1 cap collapsed it to 78.
    expect(nearTarget.quality).toBe(99);

    // Undercooked (0.5) is imperfect, not ruined: capped at 78, not 55.
    const under = scoreBowl('shoyu', [], {
      ...perfect(),
      noodles: { requested: 'default', stoppedAt: 0.5 },
    });
    expect(under.noodles.detail).toBe('undercooked');
    expect(under.quality).toBe(78);

    // Raw (0.1) is ruined: capped at 55.
    const raw = scoreBowl('shoyu', [], {
      ...perfect(),
      noodles: { requested: 'default', stoppedAt: 0.1 },
    });
    expect(raw.noodles.detail).toBe('raw');
    expect(raw.quality).toBe(55);
  });

  it('a scorched-hold fraction (0.6) is ruined, not imperfect', () => {
    // A steady scorched hold emits fraction 0.6 with verdict 'scorched'; the
    // cap must follow the verdict (55), never the raw fraction.
    const steadyScorch = scoreBowl('shoyu', [], {
      ...perfect(),
      broth: { inBandFraction: 1, overheated: true },
    });
    expect(steadyScorch.broth.fraction).toBe(0.6);
    expect(steadyScorch.broth.detail).toBe('scorched');
    expect(steadyScorch.quality).toBe(55);

    // A partly-heated scorched hold (fraction 0.4) is still scorched and ruined.
    const halfScorch = scoreBowl('shoyu', [], {
      ...perfect(),
      broth: { inBandFraction: 0.6, overheated: true },
    });
    expect(halfScorch.broth.detail).toBe('scorched');
    expect(halfScorch.quality).toBeLessThanOrEqual(55);
  });

  it('no perfect-verdict stop in the noodle window is capped by the imperfect ceiling', () => {
    // Sweep the noodle stop across the whole `perfect` window (±0.08 around
    // the target): a near-target stop must never hit the 78 imperfect cap.
    for (let stop = 0.541; stop <= 0.7; stop += 0.001) {
      const s = scoreBowl('shoyu', [], {
        ...perfect(),
        noodles: { requested: 'default', stoppedAt: stop },
      });
      if (s.noodles.detail !== 'perfect') continue;
      expect(s.quality, `stop ${stop.toFixed(3)}`).toBeGreaterThan(78);
    }
  });

  it('a cold broth caps the bowl below the old carry-through score but still sells', () => {
    const cold = scoreBowl('shoyu', [], {
      ...goodRest,
      broth: { inBandFraction: 0, overheated: false },
    });
    expect(cold.broth.detail).toBe('cold');
    expect(cold.quality).toBeLessThan(60);
    expect(cold.quality).toBeGreaterThanOrEqual(MIN_ACCEPT_QUALITY);
    expect(weakestStep(cold).label).toBe('Broth: cold');
  });

  it('a cold broth pays a smaller tip and still passes a first-time bowl', () => {
    const base = 10;
    const cold = settleBowl(
      'shoyu',
      [],
      base,
      { ...goodRest, broth: { inBandFraction: 0, overheated: false } },
      0,
      2,
      10,
    );
    const steady = settleBowl('shoyu', [], base, perfect(), 0, 2, 10);
    expect(cold.failed).toBe(false);
    expect(cold.quality).toBeGreaterThanOrEqual(MIN_ACCEPT_QUALITY);
    expect(cold.tip).toBeGreaterThan(0);
    expect(cold.tip).toBeLessThan(steady.tip);
    expect(cold.weakest.label).toBe('Broth: cold');
  });
});
