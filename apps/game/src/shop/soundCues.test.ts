import { describe, expect, it } from 'vitest';
import type { ShopEvent } from './director';
import { cueFor } from './soundCues';

const event = (type: ShopEvent['type'], outcome?: ShopEvent['outcome']): ShopEvent => ({
  beat: 1,
  customerId: 2,
  type,
  outcome,
});

describe('cueFor', () => {
  it('plays coins only for a served leave', () => {
    expect(cueFor(event('leave', 'served'))).toBe('coins');
  });

  it('stays silent for a lost leave', () => {
    expect(cueFor(event('leave', 'lost'))).toBeNull();
  });

  it('stays silent for a leave without an outcome', () => {
    expect(cueFor(event('leave'))).toBeNull();
  });

  it('stays silent on enter', () => {
    expect(cueFor(event('enter'))).toBeNull();
  });

  it('plays the ticket on spawn', () => {
    expect(cueFor(event('spawn'))).toBe('ticket');
  });

  it('plays the meow on sit', () => {
    expect(cueFor(event('sit'))).toBe('meow');
  });
});
