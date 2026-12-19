/** G1.6 tab switcher: 64x32 targets with an 8 UI px gap. */
import type Phaser from 'phaser';
import { buildHandle, type BaseButtonHandle } from './buttons';
import { SLICE_SKINS } from './nineSlice';
import { createPixelText, destroyPixelText } from '../text';

export const TAB_W = 64;
export const TAB_H = 32;
export const TAB_GAP = 8;

export type TabsHandle = {
  container: Phaser.GameObjects.Container;
  tabs: readonly BaseButtonHandle[];
  setActive(index: number): void;
  setVisible(v: boolean): void;
  destroy(): void;
};

export function createTabs(
  scene: Phaser.Scene,
  options: {
    x: number;
    y: number;
    labels: readonly string[];
    activeIndex: number;
    onSelect?: (index: number) => void;
  },
): TabsHandle {
  const { x, y, labels, activeIndex, onSelect } = options;
  const container = scene.add.container(x, y);
  const tabs = labels.map((label, i) => {
    const tx = x + i * (TAB_W + TAB_GAP);
    const handle = buildHandle({
      scene,
      id: `kit.b.tab.${i}`,
      x: tx,
      y,
      w: TAB_W,
      h: TAB_H,
      skin: SLICE_SKINS.tab_bookmark,
      zone: 'hud',
      group: 'kit.tabs',
      words: label.split(/\s+/).filter(Boolean).length,
      onClick: () => onSelect?.(i),
    });
    const text = createPixelText(scene, {
      id: `kit.b.tab.${i}.label`,
      x: tx + 8,
      y: y + 12,
      text: label,
      role: 'body',
      color: 'ink',
      parentRect: { x: tx, y, w: TAB_W, h: TAB_H },
    });
    return { handle, text };
  });
  const setActive = (index: number): void => {
    for (const [i, tab] of tabs.entries()) tab.handle.setState(i === index ? 'pressed' : 'default');
  };
  setActive(activeIndex);
  return {
    container,
    tabs: tabs.map((t) => t.handle),
    setActive,
    setVisible: (v: boolean) => {
      container.setVisible(v);
      for (const tab of tabs) {
        tab.handle.setVisible(v);
        tab.text.setVisible(v);
      }
    },
    destroy: () => {
      for (const [i, tab] of tabs.entries()) {
        destroyPixelText(`kit.b.tab.${i}.label`, tab.text);
        tab.handle.destroy();
      }
      container.destroy();
    },
  };
}
