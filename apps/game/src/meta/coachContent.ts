import type { CoachScene } from './coach';

interface CoachContent {
  readonly callout: string;
  readonly help: readonly string[];
}

export const CONTENT: Record<CoachScene, CoachContent> = {
  prep: {
    callout: 'Tap recipes, buy stock, then Open the shop!',
    help: [
      'POINTER: menu On/Off, +/- price, Buy stock',
      'KEYS: no shortcuts in Prep - tap the buttons',
      'Stock is the number of bowls you can serve today.',
    ],
  },
  kitchen: {
    callout: 'Tap a ticket to start cooking',
    help: [
      'TOUCH: ticket, HOLD the heat, STOP the noodles,',
      'tap 1-6 pads in order, then SERVE.',
      'Keep the needle green; stop on the green bar.',
    ],
  },
  shop: {
    callout: 'Watch the day run - xN button sets the speed',
    help: [
      'TOUCH: drag to pan, pinch to zoom, tap the xN speed button',
      'KEYS: arrows/WASD pan, +/- zoom',
      'xN cycles speed x1-x8; Skip day ends service at once.',
    ],
  },
  report: {
    callout: 'Read takings, then start the next day',
    help: [
      'POINTER: Upgrades or Start day',
      'KEYS: no shortcuts on the report',
      'Complaints cost reputation; tips pay extra coins.',
    ],
  },
  upgrades: {
    callout: 'Spend coins and stars to grow the shop',
    help: [
      'POINTER: tap a row button to buy or train',
      'KEYS: no shortcuts in the upgrade shop',
      'Mastery lifts quality; staff add cooking capacity.',
    ],
  },
  build: {
    callout: 'Pick a tool, tap a tile, R to rotate',
    help: [
      'TOUCH: tap a tool, tap a grid cell; panel buttons move/sell/rotate',
      'KEYS: R rotate, arrows/WASD pan, +/- zoom',
      'Tap Done (or Open shop) to leave build mode.',
    ],
  },
};
