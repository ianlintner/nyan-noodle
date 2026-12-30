/**
 * G3.4 settings sheet. Ten 32x32 controls in a 4/5-column adaptive grid.
 * Opening pauses the bridge. A native save dialog owns input until the
 * player dismisses it, imports successfully, or the sheet goes away.
 */
import type Phaser from 'phaser';
import type { Rect, ViewportModel } from '../boot/viewport';
import { layout } from './layout/table';
import { SLICE_SKINS, makeSlice } from './kit/nineSlice';
import { createToolButton, type BaseButtonHandle } from './kit/buttons';
import { createToast } from './kit/toast';
type ToastHandle = ReturnType<typeof createToast>;
import { createPixelText, setPixelTextPosition, destroyPixelText } from './text';
import { setTextVisible } from './audit';
import type { LiveBridge } from '../meta/liveBridge';
import { exportSaveV2, importSaveV2 } from '../meta/saveV2';
import type { LiveAudioHandle } from '../audio/liveAudio';
import { fullscreenAvailable, toggleFullscreen } from './fullscreen';
import './saveEditor.css';

export type SettingsLayout = { panel: Rect; status: Rect; controls: readonly Rect[] };

export const SETTINGS_IDS = [
  'settings.mute',
  'settings.musDec',
  'settings.musInc',
  'settings.sfxDec',
  'settings.sfxInc',
  'settings.pace',
  'settings.serve',
  'settings.full',
  'settings.save',
  'settings.close',
] as const;
export type SettingsId = (typeof SETTINGS_IDS)[number];

/** Cols = 5 on short viewports, 4 otherwise; 8 UI px gaps. */
export function settingsLayout(vp: ViewportModel): SettingsLayout {
  const r = layout(vp);
  const availW = vp.uiW - vp.uiSafe.left - vp.uiSafe.right;
  const availH = vp.uiH - vp.uiSafe.bottom - (r.hudTop.y + r.hudTop.h + 8);
  const w = Math.min(340, Math.max(200, availW - 16));
  const h = Math.min(240, Math.max(125, availH));
  const x = Math.floor((vp.uiW - w) / 2);
  const y = r.hudTop.y + r.hudTop.h + 8;
  const cols = h < 168 ? 5 : 4;
  const gridW = cols * 32 + (cols - 1) * 8;
  const gx = x + Math.floor((w - gridW) / 2);
  const gy =
    y +
    h -
    8 -
    (Math.ceil(SETTINGS_IDS.length / cols) * 32 + (Math.ceil(SETTINGS_IDS.length / cols) - 1) * 8);
  return {
    panel: { x, y, w, h },
    status: { x: x + 8, y: y + 8, w: w - 16, h: 32 },
    controls: SETTINGS_IDS.map((_, i) => ({
      x: gx + (i % cols) * 40,
      y: gy + Math.floor(i / cols) * 40,
      w: 32,
      h: 32,
    })),
  };
}

export type SettingsModalHandle = {
  readonly open: boolean;
  setVisible(v: boolean): void;
  toggle(): void;
  sync(vp: ViewportModel): void;
  destroy(): void;
};

// A keyboard can shrink or pan the visible part of the page without
// changing the layout viewport (or dvh). A same-origin arcade iframe has
// its own unchanged viewport, so also clip to the visible parent window.
function followKeyboard(dialog: HTMLDialogElement, signal: AbortSignal): void {
  const view = window.visualViewport;
  if (!view) return;
  const frame = window.frameElement;
  const host = frame?.ownerDocument.defaultView;
  const outer = host?.visualViewport;
  const positionEditor = (): void => {
    let left = view.offsetLeft;
    let top = view.offsetTop;
    let right = left + view.width;
    let bottom = top + view.height;
    if (frame && outer) {
      const box = frame.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const sx = window.innerWidth / box.width;
      const sy = window.innerHeight / box.height;
      left = Math.max(left, (outer.offsetLeft - box.left) * sx);
      top = Math.max(top, (outer.offsetTop - box.top) * sy);
      right = Math.min(right, (outer.offsetLeft + outer.width - box.left) * sx);
      bottom = Math.min(bottom, (outer.offsetTop + outer.height - box.top) * sy);
    }
    if (right <= left || bottom <= top) return;
    dialog.style.setProperty('--save-left', `${(left + right) / 2}px`);
    dialog.style.setProperty('--save-top', `${(top + bottom) / 2}px`);
    dialog.style.setProperty('--save-width', `${right - left}px`);
    dialog.style.setProperty('--save-height', `${bottom - top}px`);
  };
  for (const viewport of [view, outer]) {
    viewport?.addEventListener('resize', positionEditor, { signal });
    viewport?.addEventListener('scroll', positionEditor, { signal });
  }
  // A host document scroll can move the frame without panning its visual viewport.
  host?.addEventListener('scroll', positionEditor, { signal });
  positionEditor();
}

export function createSettingsModal(
  scene: Phaser.Scene,
  bridge: LiveBridge,
  liveAudio: LiveAudioHandle,
): SettingsModalHandle {
  const vp = scene.registry.get('v2Viewport') as ViewportModel;
  const at = settingsLayout(vp);
  const panel = makeSlice(scene, SLICE_SKINS.sheet_oak, at.panel.w, at.panel.h);
  panel.setPosition(at.panel.x, at.panel.y);
  const statusText = createPixelText(scene, {
    id: 'settings.status',
    x: at.status.x + 2,
    y: at.status.y + 8,
    text: '',
    role: 'body',
    color: 'ink',
    parentRect: at.status,
  });
  // Update the actual label and its audited text/bounds together, even without a resize.
  let statusBox = at.status;
  const setStatus = (text: string): void => {
    setPixelTextPosition(
      statusText,
      'settings.status',
      statusBox.x + 2,
      statusBox.y + 8,
      statusBox,
      text,
      7,
    );
  };
  const toast: ToastHandle = createToast(scene, {
    id: 'settings.toast',
    x: Math.floor((vp.uiW - 200) / 2),
    y: at.panel.y + 44,
    body: 'Takes effect tomorrow',
  });
  toast.setVisible(false);
  let editor: { dialog: HTMLDialogElement; listener: AbortController } | null = null;
  const closeEditor = (): void => {
    editor?.listener.abort();
    editor?.dialog.close();
    editor?.dialog.remove();
    editor = null;
  };

  const showSaveOverlay = (): void => {
    if (editor) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'save-editor';
    dialog.setAttribute('aria-label', 'Save data');
    // Phaser also listens on window for events outside the canvas. A tap can
    // otherwise open Save again underneath Apply, replacing the pasted text.
    // Keep native selection, scrolling and the subsequent button click intact.
    for (const event of ['touchstart', 'touchend', 'touchcancel', 'mousedown', 'mouseup']) {
      dialog.addEventListener(event, (e) => e.stopPropagation());
    }
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      closeEditor();
    });
    const label = document.createElement('label');
    label.textContent = 'Save data';
    const area = document.createElement('textarea');
    area.id = 'save-data';
    label.htmlFor = area.id;
    area.spellcheck = false;
    area.autocapitalize = 'off';
    area.value = exportSaveV2(bridge.getState().save).json;
    const message = document.createElement('div');
    message.setAttribute('role', 'alert');
    area.addEventListener('input', () => {
      message.textContent = '';
      area.removeAttribute('aria-invalid');
    });
    const row = document.createElement('div');
    const apply = document.createElement('button');
    apply.textContent = 'Apply';
    const dismiss = document.createElement('button');
    dismiss.textContent = 'Close';
    // Do not bring up a phone keyboard before the player chooses to edit.
    dismiss.autofocus = true;
    apply.addEventListener('click', () => {
      try {
        bridge.replaceSave(importSaveV2(area.value));
        closeEditor();
      } catch (error) {
        message.textContent = error instanceof Error ? error.message : String(error);
        area.setAttribute('aria-invalid', 'true');
      }
    });
    dismiss.addEventListener('click', closeEditor);
    row.append(apply, dismiss);
    dialog.append(label, area, message, row);
    const listener = new AbortController();
    document.body.appendChild(dialog);
    try {
      followKeyboard(dialog, listener.signal);
      dialog.showModal();
    } catch (error) {
      listener.abort();
      dialog.remove();
      if (typeof dialog.showModal === 'function' && !(error instanceof DOMException)) throw error;
      setStatus('Save unavailable');
      return;
    }
    editor = { dialog, listener };
    repaint();
  };

  const controls = new Map<SettingsId, BaseButtonHandle>();

  const repaint = (): void => {
    const settings = liveAudio.settings;
    const state = bridge.getState().save;
    setStatus(
      `MUS ${Math.round(settings.music * 100)} SFX ${Math.round(settings.sfx * 100)} ${state.pace} ${state.manualServe ? 'TAP' : 'AUTO'}${settings.muted ? ' MUTE' : ''}`,
    );
    controls.get('settings.mute')?.setIcon?.(settings.muted ? 'icon/sound_off' : 'icon/sound_on');
  };

  const actions: Record<SettingsId, () => void> = {
    'settings.mute': () => {
      void liveAudio.changeSettings({ muted: !liveAudio.settings.muted }).then(() => {
        void liveAudio.saveSettings();
        repaint();
      });
    },
    'settings.musDec': () => {
      void liveAudio
        .changeSettings({ music: Math.max(0, liveAudio.settings.music - 0.1) })
        .then(() => {
          void liveAudio.saveSettings();
          repaint();
        });
    },
    'settings.musInc': () => {
      void liveAudio
        .changeSettings({ music: Math.min(1, liveAudio.settings.music + 0.1) })
        .then(() => {
          void liveAudio.saveSettings();
          repaint();
        });
    },
    'settings.sfxDec': () => {
      void liveAudio.changeSettings({ sfx: Math.max(0, liveAudio.settings.sfx - 0.1) }).then(() => {
        void liveAudio.saveSettings();
        repaint();
      });
    },
    'settings.sfxInc': () => {
      void liveAudio.changeSettings({ sfx: Math.min(1, liveAudio.settings.sfx + 0.1) }).then(() => {
        void liveAudio.saveSettings();
        repaint();
      });
    },
    'settings.pace': () => {
      const next = bridge.getState().save.pace === '1x' ? '1.5x' : '1x';
      bridge.updateSettings({ pace: next });
      repaint();
    },
    'settings.serve': () => {
      const next = !bridge.getState().save.manualServe;
      bridge.updateSettings({ manualServe: next });
      toast.setVisible(true);
      repaint();
    },
    'settings.full': () => {
      if (fullscreenAvailable()) toggleFullscreen();
    },
    'settings.save': showSaveOverlay,
    'settings.close': () => handle.toggle(),
  };

  SETTINGS_IDS.forEach((id, i) => {
    const rect = at.controls[i]!;
    controls.set(
      id,
      createToolButton(scene, {
        id,
        x: rect.x,
        y: rect.y,
        iconKey:
          id === 'settings.mute'
            ? liveAudio.settings.muted
              ? 'icon/sound_off'
              : 'icon/sound_on'
            : id === 'settings.save'
              ? 'icon/book_album'
              : id === 'settings.close'
                ? 'icon/cross'
                : id === 'settings.full'
                  ? 'icon/fullscreen'
                  : id === 'settings.pace'
                    ? 'icon/clock'
                    : id === 'settings.serve'
                      ? 'icon/check'
                      : id === 'settings.musInc' || id === 'settings.sfxInc'
                        ? 'icon/plus'
                        : id === 'settings.musDec' || id === 'settings.sfxDec'
                          ? 'icon/minus'
                          : undefined,
        zone: 'sheet',
        group: 'settings',
        onClick: actions[id],
      }),
    );
  });
  // Start as "open" so the explicit setVisible(false) below registers the
  // hidden geometry with the audit hook; the widgets themselves start visible.
  let visible = true;
  repaint();

  const handle: SettingsModalHandle = {
    get open() {
      return visible;
    },
    setVisible(v) {
      if (visible === v) return;
      visible = v;
      bridge.setPaused(v);
      if (!v) closeEditor();
      panel.setVisible(v);
      statusText.setVisible(v);
      setTextVisible('settings.status', v);
      if (v) repaint();
      else toast.setVisible(false);
      for (const button of controls.values()) button.setVisible(v);
    },
    toggle() {
      handle.setVisible(!visible);
    },
    sync(nextVp) {
      const next = settingsLayout(nextVp);
      panel.setPosition(next.panel.x, next.panel.y);
      panel.setDisplaySize(next.panel.w, next.panel.h);
      statusBox = next.status;
      setStatus(statusText.text);
      SETTINGS_IDS.forEach((id, i) =>
        controls.get(id)!.setPosition(next.controls[i]!.x, next.controls[i]!.y),
      );
      toast.setPosition(Math.floor((nextVp.uiW - 200) / 2), next.panel.y + 44);
    },
    destroy() {
      closeEditor();
      panel.destroy();
      destroyPixelText('settings.status', statusText);
      toast.destroy();
      for (const button of controls.values()) button.destroy();
    },
  };
  handle.setVisible(false);
  return handle;
}
