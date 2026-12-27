import { describe, expect, it } from 'vitest';
import {
  isFailedOrder,
  MIN_ACCEPT_QUALITY,
  comboMultiplier,
  reputationDeltaForQuality,
  rushBonus,
  scoreBowl,
  scoreBroth,
  scoreNoodles,
  scoreToppings,
  settleBowl,
  tipForQuality,
  weakestStep,
} from './cooking';
import type { CookMeasurements } from './cooking';

const perfect = (over: Partial<CookMeasurements> = {}): CookMeasurements => ({
  broth: { inBandFraction: 1.0, overheated: false },
  noodles: { requested: 'default', stoppedAt: 0.62 },
  toppings: { applied: ['nori', 'scallion'] },
  ...over,
});

describe('scoreBroth', () => {
  it('rewards time in band and penalises raw/scorched', () => {
    expect(scoreBroth({ inBandFraction: 1.0, overheated: false }).fraction).toBe(1);
    expect(scoreBroth({ inBandFraction: 0.1, overheated: false }).fraction).toBe(0);
    expect(scoreBroth({ inBandFraction: 0.1, overheated: false }).detail).toBe('cold');
    expect(scoreBroth({ inBandFraction: 0.85, overheated: false }).detail).toBe('perfect');
    expect(scoreBroth({ inBandFraction: 0.7, overheated: false }).fraction).toBe(0.7);
  });

  it('caps a steady but overheated hold as scorched', () => {
    const s = scoreBroth({ inBandFraction: 1.0, overheated: true });
    expect(s.detail).toBe('scorched');
    expect(s.fraction).toBe(0.6);
  });

  it('is monotonic non-decreasing in in-band fraction when not overheated', () => {
    let prev = -1;
    for (let f = 0; f <= 1; f += 0.05) {
      const s = scoreBroth({ inBandFraction: f, overheated: false }).fraction;
      expect(s).toBeGreaterThanOrEqual(prev);
      prev = s;
    }
  });
});

describe('scoreNoodles', () => {
  it('is perfect at the requested doneness target', () => {
    expect(scoreNoodles({ requested: 'firm', stoppedAt: 0.7 }).fraction).toBeCloseTo(1, 5);
    expect(scoreNoodles({ requested: 'soft', stoppedAt: 0.55 }).fraction).toBeCloseTo(1, 5);
  });

  it('degrades monotonically with distance from the target', () => {
    const base = scoreNoodles({ requested: 'firm', stoppedAt: 0.7 }).fraction;
    expect(scoreNoodles({ requested: 'firm', stoppedAt: 0.6 }).fraction).toBeLessThan(base);
    expect(scoreNoodles({ requested: 'firm', stoppedAt: 0.8 }).fraction).toBeLessThan(base);
  });

  it('classifies raw under / over cooked', () => {
    expect(scoreNoodles({ requested: 'firm', stoppedAt: 0.1 }).detail).toBe('raw');
    expect(scoreNoodles({ requested: 'firm', stoppedAt: 0.98 }).detail).toBe('overcooked');
  });
});

describe('scoreToppings', () => {
  it('is complete when required toppings arrive in order', () => {
    const s = scoreToppings('shoyu', [], { applied: ['nori', 'scallion'] });
    expect(s.detail).toBe('complete');
    expect(s.fraction).toBe(1);
  });

  it('penalises missing toppings', () => {
    const s = scoreToppings('shoyu', [], { applied: ['nori'] });
    expect(s.detail).toBe('missing');
    expect(s.fraction).toBeLessThan(1);
  });

  it('penalises extra (unrequested) toppings', () => {
    const s = scoreToppings('shoyu', [], { applied: ['nori', 'scallion', 'egg'] });
    expect(s.fraction).toBeLessThan(1);
  });

  it('includes the customer requested extras in the required set', () => {
    const s = scoreToppings('shoyu', ['egg'], { applied: ['nori', 'scallion', 'egg'] });
    expect(s.detail).toBe('complete');
    expect(s.fraction).toBe(1);
  });
});

describe('scoreBowl', () => {
  it('scores a perfect bowl at 100', () => {
    expect(scoreBowl('shoyu', [], perfect()).quality).toBe(100);
  });

  it('scores a fully-burned bowl at 0', () => {
    const bad: CookMeasurements = {
      broth: { inBandFraction: 0, overheated: false },
      noodles: { requested: 'firm', stoppedAt: 0 },
      toppings: { applied: [] },
    };
    expect(scoreBowl('shoyu', [], bad).quality).toBe(0);
  });

  it('clamps quality to [0, 100]', () => {
    expect(scoreBowl('shoyu', [], perfect()).quality).toBeLessThanOrEqual(100);
    expect(scoreBowl('shoyu', [], perfect()).quality).toBeGreaterThanOrEqual(0);
  });
});

describe('a ruined broth is felt', () => {
  const goodRest = {
    noodles: { requested: 'default' as const, stoppedAt: 0.62 },
    toppings: { applied: ['nori', 'scallion'] },
  };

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

  it('a scorched broth costs quality and tips less than a steady hold', () => {
    const scorched = scoreBowl('shoyu', [], {
      ...goodRest,
      broth: { inBandFraction: 1, overheated: true },
    });
    const steady = scoreBowl('shoyu', [], perfect());
    expect(scorched.broth.detail).toBe('scorched');
    expect(scorched.quality).toBeLessThan(steady.quality);
    expect(weakestStep(scorched).label).toBe('Broth: scorched');
    expect(tipForQuality(scorched.quality, 10)).toBeLessThan(tipForQuality(steady.quality, 10));
  });

  it('names the step whose cap actually limited the bowl over a lower-scoring step', () => {
    // Lukewarm broth is the ruined-broth cap (55) and is the only step limiting
    // this bowl; the noodles and toppings are perfect, so the label names Broth.
    const brothBound = scoreBowl('shoyu', [], {
      broth: { inBandFraction: 0.7, overheated: false },
      noodles: { requested: 'default', stoppedAt: 0.62 },
      toppings: { applied: ['nori', 'scallion'] },
    });
    expect(brothBound.quality).toBe(55);
    expect(weakestStep(brothBound).label).toBe('Broth: lukewarm');

    // When a low-fraction step binds, it is still the one named: a raw noodle
    // (0) caps at 55 even with a perfect broth.
    const noodleBound = scoreBowl('shoyu', [], {
      broth: { inBandFraction: 1, overheated: false },
      noodles: { requested: 'default', stoppedAt: 0.1 },
      toppings: { applied: ['nori', 'scallion'] },
    });
    expect(noodleBound.quality).toBe(55);
    expect(weakestStep(noodleBound).label).toBe('Noodles: raw');

    // Two imperfect steps tying at the 78 ceiling (undercooked noodles +
    // a wrong-order topping pass) name the lower-fraction step, which is the
    // one with the worse per-step score.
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

  it('improving toppings never lowers quality when broth becomes the weakest step', () => {
    // Lukewarm broth (0.4) is ruined; missing toppings (0) are the weakest
    // until the player places every topping, which used to switch the cap from
    // 78 to 55 and *lower* quality as a reward for better play.
    const lukewarm = {
      ...goodRest,
      broth: { inBandFraction: 0.4, overheated: false },
    };
    const missing = scoreBowl('shoyu', [], {
      ...lukewarm,
      toppings: { applied: [] },
    });
    const complete = scoreBowl('shoyu', [], lukewarm);
    expect(complete.toppings.fraction).toBeGreaterThan(missing.toppings.fraction);
    expect(complete.quality).toBeGreaterThanOrEqual(missing.quality);
    expect(complete.quality).toBe(55);
  });

  it('a better topping pass never costs quality or tip, even when it flips the weakest step to broth', () => {
    // Regression for the crossover: with lukewarm broth the bowl quality is
    // capped at 55 regardless of which step is currently weakest, so going from
    // "every requested topping in the wrong slot" (fraction 0.9) to the correct
    // pass (1.0) can only help, never quietly cost a coin.
    const lukewarm = {
      broth: { inBandFraction: 0.4, overheated: false },
      noodles: goodRest.noodles,
    };
    const sloppy = scoreBowl('shoyu', [], {
      ...lukewarm,
      toppings: { applied: ['nori', 'scallion', 'chashu', 'egg'] },
    });
    const correct = scoreBowl('shoyu', [], {
      ...lukewarm,
      toppings: { applied: ['nori', 'scallion'] },
    });
    expect(sloppy.toppings.fraction).toBeLessThan(correct.toppings.fraction);
    expect(weakestStep(sloppy).label).toMatch(/^Broth:/);
    expect(weakestStep(correct).label).toBe('Broth: lukewarm');
    expect(correct.quality).toBeGreaterThanOrEqual(sloppy.quality);
    expect(tipForQuality(correct.quality, 13)).toBeGreaterThanOrEqual(
      tipForQuality(sloppy.quality, 13),
    );
  });

  it('a scorched bowl tips less than a steady bowl at the cheapest cart price', () => {
    const scorched = settleBowl(
      'shoyu',
      [],
      6,
      {
        ...goodRest,
        broth: { inBandFraction: 1, overheated: true },
      },
      0,
      2,
      10,
    );
    const steady = settleBowl('shoyu', [], 6, perfect(), 0, 2, 10);
    expect(scorched.quality).toBeLessThan(steady.quality);
    expect(scorched.tip).toBeLessThan(steady.tip);
    expect(scorched.bonusCoins).toBeLessThan(steady.bonusCoins);
  });

  it('a steady bowl keeps full quality and names the weakest step', () => {
    const steady = scoreBowl('shoyu', [], perfect());
    expect(steady.quality).toBe(100);
    expect(weakestStep(steady).label).toBe('Broth: perfect');
  });

  it('a cold broth pays a smaller tip and still passes a first-time bowl', () => {
    const base = 10;
    const cold = settleBowl(
      'shoyu',
      [],
      base,
      {
        ...goodRest,
        broth: { inBandFraction: 0, overheated: false },
      },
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

  it('cold, scorched and steady bowls each name their verdict and sort tips at every supported price', () => {
    // The cart sells from ~6 coins up to ~40 with reputation/mastery; the
    // review found a scorched bowl tying a steady bowl's tip at the low end.
    const cases = {
      cold: { ...goodRest, broth: { inBandFraction: 0, overheated: false } },
      scorched: { ...goodRest, broth: { inBandFraction: 1, overheated: true } },
      steady: perfect(),
    } as const;
    for (let price = 6; price <= 40; price += 1) {
      const cold = settleBowl('shoyu', [], price, cases.cold, 0, 2, 10);
      const scorched = settleBowl('shoyu', [], price, cases.scorched, 0, 2, 10);
      const steady = settleBowl('shoyu', [], price, cases.steady, 0, 2, 10);
      expect(cold.weakest.label, `price ${price}`).toBe('Broth: cold');
      expect(scorched.weakest.label, `price ${price}`).toBe('Broth: scorched');
      expect(steady.weakest.label, `price ${price}`).toBe('Broth: perfect');
      expect(cold.quality, `price ${price}`).toBeGreaterThanOrEqual(MIN_ACCEPT_QUALITY);
      expect(scorched.quality, `price ${price}`).toBeGreaterThanOrEqual(MIN_ACCEPT_QUALITY);
      expect(cold.failed || scorched.failed, `price ${price}`).toBe(false);
      expect(cold.tip, `price ${price}`).toBeLessThan(steady.tip);
      expect(scorched.tip, `price ${price}`).toBeLessThan(steady.tip);
      expect(cold.bonusCoins, `price ${price}`).toBeLessThan(steady.bonusCoins);
      expect(scorched.bonusCoins, `price ${price}`).toBeLessThan(steady.bonusCoins);
    }
  });

  it('a one-tap cold hold (only a fifth of samples in band) still passes but tips less than steady', () => {
    // The playtest: press once, then let the needle fall. The hold lands at
    // fraction ~0.22 (below the 0.25 cold line), so the bowl sells at the cold
    // cap rather than being carried to full price by the other two steps.
    const oneTap = settleBowl(
      'shoyu',
      [],
      13,
      {
        noodles: goodRest.noodles,
        toppings: goodRest.toppings,
        broth: { inBandFraction: 13 / 60, overheated: false },
      },
      0,
      2,
      10,
    );
    const steady = settleBowl('shoyu', [], 13, perfect(), 0, 2, 10);
    expect(oneTap.failed).toBe(false);
    expect(oneTap.quality).toBeGreaterThanOrEqual(MIN_ACCEPT_QUALITY);
    expect(oneTap.quality).toBeLessThan(70);
    expect(oneTap.weakest.label).toBe('Broth: cold');
    expect(oneTap.tip).toBeLessThan(steady.tip);
  });
});

describe('tip / rush / combo / reputation', () => {
  it('tips scale with quality and are zero for failed bowls', () => {
    expect(tipForQuality(100, 10)).toBeGreaterThan(tipForQuality(60, 10));
    expect(tipForQuality(MIN_ACCEPT_QUALITY - 1, 10)).toBe(0);
  });

  it('rush bonus shrinks as completion time grows and disappears past threshold', () => {
    const fast = rushBonus(100, 2, 10);
    const slow = rushBonus(100, 8, 10);
    expect(fast).toBeGreaterThan(slow);
    expect(rushBonus(100, 11, 10)).toBe(0);
    expect(rushBonus(30, 2, 10)).toBe(0);
  });

  it('combo multiplier ramps and caps at 1.5x', () => {
    expect(comboMultiplier(1)).toBe(1);
    expect(comboMultiplier(3)).toBeCloseTo(1.1);
    expect(comboMultiplier(11)).toBeCloseTo(1.5);
    expect(comboMultiplier(100)).toBe(1.5);
  });

  it('reputation delta is 0 for mediocre bowls', () => {
    expect(reputationDeltaForQuality(50)).toBe(0);
    expect(reputationDeltaForQuality(95)).toBeGreaterThan(0);
  });
});

describe('settleBowl', () => {
  it('perfect fast bowl pays tip + rush scaled by combo', () => {
    const p = settleBowl('shoyu', [], 10, perfect(), 3, 2, 10);
    expect(p.failed).toBe(false);
    expect(p.tip).toBeGreaterThan(0);
    expect(p.rush).toBeGreaterThan(0);
    expect(p.comboMultiplier).toBeCloseTo(1.1);
    expect(p.bonusCoins).toBe(Math.round((p.tip + p.rush) * p.comboMultiplier));
  });

  it('failed bowl pays nothing and returns failed=true', () => {
    const bad: CookMeasurements = {
      broth: { inBandFraction: 0, overheated: false },
      noodles: { requested: 'firm', stoppedAt: 0 },
      toppings: { applied: [] },
    };
    const p = settleBowl('shoyu', [], 10, bad, 5, 2, 10);
    expect(p.failed).toBe(true);
    expect(isFailedOrder(p.quality)).toBe(true);
    expect(p.tip).toBe(0);
    expect(p.rush).toBe(0);
    expect(p.bonusCoins).toBe(0);
    expect(p.reputationDelta).toBe(0);
  });

  it('is deterministic', () => {
    const a = settleBowl('miso', ['egg'], 12, perfect(), 2, 4, 12);
    const b = settleBowl('miso', ['egg'], 12, perfect(), 2, 4, 12);
    expect(a).toEqual(b);
  });

  it('a raised accept bar (picky regular) fails a bowl the base 40 bar accepts', () => {
    // A good-but-not-perfect bowl lands above MIN_ACCEPT_QUALITY (40) but below a
    // picky regular's bar (40 + 12 = 52); the live kitchen feedback must agree with
    // settleDay rather than showing a false accept.
    const mid: CookMeasurements = {
      broth: { inBandFraction: 0.9, overheated: false },
      noodles: { requested: 'firm', stoppedAt: 0.9 }, // overcooked: triangle falloff
      toppings: { applied: ['nori', 'scallion'] }, // complete for shoyu default
    };
    const quality = scoreBowl('shoyu', [], mid).quality;
    // The base settle accepts it:
    const base = settleBowl('shoyu', [], 10, mid, 0, 2, 10);
    expect(base.failed).toBe(false);
    expect(quality).toBeGreaterThanOrEqual(MIN_ACCEPT_QUALITY);

    // A picky regular holds it to a higher bar; a bar just above the bowl's own
    // quality rejects it, exactly as settleDay's acceptBar = 40 + traitQualityBar
    // ('picky') would for a mid-quality bowl.
    const picky = settleBowl('shoyu', [], 10, mid, 0, 2, 10, quality + 1);
    expect(picky.failed).toBe(true);
    expect(picky.quality).toBe(quality);
    expect(picky.tip).toBe(0);
    expect(picky.bonusCoins).toBe(0);
  });
});
