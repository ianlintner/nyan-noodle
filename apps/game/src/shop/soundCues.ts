import type { SfxName } from '../audio/synth';
import type { ShopEvent } from './director';

/** Maps shop events to the cue that should play; null means the event is silent. */
export function cueFor(event: ShopEvent): SfxName | null {
  switch (event.type) {
    case 'spawn':
      return 'ticket';
    case 'sit':
      return 'meow';
    case 'leave':
      return event.outcome === 'served' ? 'coins' : null;
    default:
      return null;
  }
}
