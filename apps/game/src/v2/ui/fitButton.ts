/** A primary button that is rebuilt when its width changes, so skin and hit box always agree. */
import type Phaser from 'phaser';
import type { Rect } from '../boot/viewport';
import {
  createPrimaryButton,
  type BaseButtonHandle,
  type PrimaryButtonOptions,
} from './kit/buttons';

export function createFitButton(
  scene: Phaser.Scene,
  options: Omit<PrimaryButtonOptions, 'x' | 'y' | 'uiW' | 'uiH'>,
) {
  let handle: BaseButtonHandle | undefined;
  let width = 0;
  let shown = false;
  return {
    fit(r: Rect): void {
      if (handle && r.w === width) {
        handle.setPosition(r.x, r.y);
      } else {
        handle?.destroy();
        width = r.w;
        handle = createPrimaryButton(scene, {
          ...options,
          x: r.x,
          y: r.y,
          uiW: r.w,
          uiH: r.h,
        });
      }
      handle.setVisible(shown);
    },
    setVisible(v: boolean): void {
      shown = v;
      handle?.setVisible(v);
    },
    destroy(): void {
      handle?.destroy();
    },
  };
}
