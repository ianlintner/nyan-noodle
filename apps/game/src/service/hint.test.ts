import { describe, expect, it } from 'vitest';
import { hintCopy, introCopy, stageCopy } from './hint';

const STAGES = ['broth', 'noodles', 'toppings', 'serve'] as const;

describe('kitchen instructions', () => {
  it('never send a touch player to the keyboard', () => {
    for (const stage of STAGES)
      expect(stageCopy(stage, true, 3), stage).not.toMatch(/SPACE|press/i);
    expect(hintCopy(true, 3)).not.toMatch(/SPACE|W heat/);
  });

  it('use the words printed on the touch buttons', () => {
    expect(stageCopy('broth', true, 3)).toContain('HOLD');
    expect(stageCopy('noodles', true, 3)).toContain('STOP');
    expect(stageCopy('serve', true, 3)).toContain('SERVE');
    for (const word of ['HOLD', 'STOP', 'SERVE', '1-3 toppings'])
      expect(hintCopy(true, 3)).toContain(word);
  });

  it('keep the key legend on desktop', () => {
    expect(stageCopy('broth', false, 2)).toContain('hold SPACE');
    expect(stageCopy('noodles', false, 2)).toContain('press SPACE');
    expect(stageCopy('serve', false, 2)).toContain('SPACE');
    expect(hintCopy(false, 2)).toContain('SPACE');
  });

  it('fit the cooking panel: two lines of at most 34 characters', () => {
    for (const touch of [true, false])
      for (const stage of STAGES) {
        const lines = stageCopy(stage, touch, 6).split('\n');
        expect(lines.length).toBeLessThanOrEqual(2);
        for (const line of lines) expect(line.length, line).toBeLessThanOrEqual(34);
      }
  });

  it('name the right action in the pre-ticket message for each input', () => {
    expect(introCopy(false, true, () => 1)).toContain('Tap');
    expect(introCopy(false, false, () => 1)).toContain('Click');
    expect(introCopy(true, false, () => 3)).toContain('Day 3');
    // Free-play has no session at all; reading the day must not be attempted.
    expect(
      introCopy(false, false, () => {
        throw new Error('no session');
      }),
    ).toContain('Click');
  });
});
