import 'phaser';
import { isV2Enabled } from './v2/boot/flag';

// Keep Phaser in the entry chunk (Vite emits phaser-*.js in index.html) while the
// classic modules — which construct a Session at import time — stay lazy. The v2
// path never loads them, so no session or classic scene runs under ?v2=1.
if (isV2Enabled()) {
  void import('./v2/boot/shell').then((m) => m.bootV2());
} else {
  void import('./classicBoot').then((m) => m.bootClassic());
}
