import Phaser from 'phaser';
import { getTier } from '@nyan-noodle/sim';
import { NATIVE_HEIGHT, NATIVE_WIDTH } from '../config';
import { createButton, drawPanel, pixelText } from '../theme/hud';
import type { ButtonHandle } from '../theme/hud';
import { color } from '../theme/palette';
import { ATLAS_KEY, catAnimKey, createCatAnimations } from '../shop/CatActor';
import { session } from './session';
import type { SaveSummary } from './session';
import { audio } from '../audio/manager';
import { createSettingsPanel } from '../audio/settingsPanel';
import { persistAudioSettings } from '../audio/controller';
import { SCENE_KEYS, backdrop, loadAtlas, messageLine, starsText } from './ui';

export const TITLE_SCENE_KEY = SCENE_KEYS.title;

/** Title screen: Continue / New Game / Import / Export. */
export class TitleScene extends Phaser.Scene {
  private summary: SaveSummary | null = null;
  private armedNewGame = false;
  private msg!: ReturnType<typeof messageLine>;
  private newButton!: ButtonHandle;
  private audioPanel: ReturnType<typeof createSettingsPanel> | null = null;
  private soundButton!: ButtonHandle;

  constructor() {
    super(TITLE_SCENE_KEY);
  }

  preload(): void {
    loadAtlas(this);
  }

  create(): void {
    this.armedNewGame = false;
    backdrop(this);
    createCatAnimations(this);
    this.decorate();
    // Dark backing keeps the warm logo/subtitle crisp against the lit wall.
    const logo = pixelText(this, NATIVE_WIDTH / 2, 28, 'NYAN NOODLE', {
      scale: 3,
      token: 'lanternYellow',
      originX: 0.5,
    });
    logo.setStroke('#3d2b3f', 3);
    logo.setShadow(1, 2, '#3d2b3f', 0, false, false);
    const subtitle = pixelText(this, NATIVE_WIDTH / 2, 58, 'a cozy cat ramen shop', {
      token: 'cream',
      originX: 0.5,
    });
    subtitle.setStroke('#3d2b3f', 2);
    subtitle.setShadow(1, 1, '#3d2b3f', 0, false, false);
    audio.setMusicMode('prep');
    this.soundButton = createButton(this, 422, 12, 52, 14, this.soundLabel(), () =>
      this.toggleAudioPanel(),
    );
    this.msg = messageLine(this, 212);
    this.registry.set('titleReady', false);
    // Phaser destroys scene-owned objects on shutdown; the panel handle must not survive it.
    this.events.once('shutdown', () => {
      this.audioPanel = null;
    });
    void session.peek().then((summary) => {
      this.summary = summary;
      this.buildMenu();
      if (session.lastError) this.msg.say(`Save problem: ${session.lastError}`, false);
      else if (session.lastWarning) {
        this.msg.say(`Note: ${session.lastWarning}`, true);
      }
      this.registry.set('titleReady', true);
    });
    this.exposeDebugApi();
  }

  private soundLabel(): string {
    return audio.state.muted ? 'Muted' : 'Sound';
  }

  private decorate(): void {
    const g = this.add.graphics();
    const w = NATIVE_WIDTH;
    const h = NATIVE_HEIGHT;
    const counterTop = 186;

    // Shopfront: noren panels hanging from the top beam, clear of the title and Sound button.
    for (const [x, count] of [
      [8, 3],
      [w - 144, 3],
    ] as const) {
      for (let i = 0; i < count; i += 1) {
        this.add.image(x + i * 16, 0, ATLAS_KEY, 'furniture/noren').setOrigin(0, 0);
      }
    }
    g.fillStyle(color('woodDark'), 1);
    g.fillRect(0, 0, w, 3);
    g.fillStyle(color('woodLight'), 1);
    g.fillRect(0, 2, w, 1);

    // Warm lanterns flanking the logo, each with a halo that motivates the wall glow.
    for (const x of [104, 376]) {
      g.fillStyle(color('lanternYellow'), 0.13);
      g.fillCircle(x, 66, 34);
      this.add.image(x, 34, ATLAS_KEY, 'furniture/lantern').setOrigin(0.5, 0);
    }

    // Wooden counter foreground strip across the lower third; the cat/bowl feet rest on it.
    g.fillStyle(color('outline'), 1);
    g.fillRect(0, counterTop, w, h - counterTop);
    g.fillStyle(color('woodMid'), 1);
    g.fillRect(0, counterTop + 2, w, h - counterTop - 2);
    g.fillStyle(color('woodLight'), 1);
    g.fillRect(0, counterTop + 2, w, 2);
    for (let x = 0; x < w; x += 24) {
      g.fillStyle(color('woodDark'), 0.5);
      g.fillRect(x, counterTop + 5, 1, h - counterTop - 5);
    }

    // Two cats grounded on the counter with soft contact shadows.
    for (const [x, coat] of [
      [44, 'tabby'],
      [436, 'grey'],
    ] as const) {
      this.add.ellipse(x, counterTop + 5, 34, 6, color('ink'), 0.55);
      const cat = this.add
        .sprite(x, counterTop + 4, ATLAS_KEY)
        .setOrigin(0.5, 1)
        .setScale(2);
      cat.play(catAnimKey(coat, 'down', 'idle'));
    }

    // Ramen bowls on the flanks, always outside the menu panel (164..316, 78..198).
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
    for (const [x, frame] of [
      [100, 'food/bowl_shoyu'],
      [380, 'food/bowl_miso'],
    ] as const) {
      this.add.ellipse(x, counterTop + 5, 46, 6, color('ink'), 0.5);
      const bowl = this.add.image(x, counterTop + 2, ATLAS_KEY, frame).setScale(2.5);
      bowl.setOrigin(0.5, 1);
      const steam = this.add.image(x + 14, counterTop - 34, ATLAS_KEY, 'fx/steam').setScale(1.5);
      if (!reduceMotion) {
        this.tweens.add({
          targets: steam,
          y: counterTop - 44,
          alpha: { from: 0.35, to: 0.8 },
          duration: 1100,
          yoyo: true,
          repeat: -1,
        });
      }
    }

    // Grounding prop beside the menu: a maneki-neko keeping watch over the counter.
    this.add.image(154, counterTop + 2, ATLAS_KEY, 'furniture/maneki_neko').setOrigin(0.5, 1);
    this.add.image(326, counterTop + 2, ATLAS_KEY, 'furniture/counter').setOrigin(0.5, 1);
  }

  private buildMenu(): void {
    const { content } = drawPanel(this, 164, 78, 152, 120, { title: 'Welcome!' });
    const x = content.x + 6;
    const w = content.width - 12;
    let y = content.y + 6;
    const add = (label: string, onClick: () => void): ButtonHandle => {
      const b = createButton(this, x, y, w, 18, label, onClick);
      y += 22;
      return b;
    };
    const s = this.summary;
    const cont = add(s ? 'Continue' : 'Continue (no save)', () => void this.continueGame());
    cont.setDim(!s);
    this.newButton = add('New game', () => this.newGame());
    add('Import save', () => this.importSave());
    const exp = add('Export save', () => void this.exportSave());
    exp.setDim(!s);

    // Warm highlight + caret identify the recommended action. The button's own
    // label stays literal ('New game') because the mobile hit tests look it up.
    const primaryY = content.y + 6 + (s ? 0 : 22);
    const highlight = this.add.graphics();
    highlight.lineStyle(1, color('brothGold'), 1);
    highlight.strokeRect(x - 1, primaryY - 1, w + 2, 20);
    pixelText(this, x + 3, primaryY + 5, '>', { token: 'woodDark' });

    if (s) {
      pixelText(
        this,
        NATIVE_WIDTH / 2,
        204,
        `Day ${s.day} - ${getTier(s.tierId).name} - ${s.fishCoins}c - ${starsText(s.reputation)}`,
        { token: 'cream', originX: 0.5 },
      );
    }
    const footer = pixelText(
      this,
      NATIVE_WIDTH / 2,
      NATIVE_HEIGHT - 12,
      'Saves live in this browser only',
      {
        token: 'cream',
        originX: 0.5,
      },
    );
    footer.setStroke('#3d2b3f', 2);
  }

  private toggleAudioPanel(): void {
    if (this.audioPanel) {
      this.audioPanel.destroy();
      this.audioPanel = null;
      this.soundButton.setLabel(this.soundLabel());
      return;
    }
    this.audioPanel = createSettingsPanel(this, 324, 70, 152, 128, (settings) => {
      persistAudioSettings(settings);
      this.soundButton.setLabel(this.soundLabel());
    });
    this.msg.say('Drag the faders: master / music / sfx');
  }

  private async continueGame(): Promise<void> {
    try {
      // A save from before a reload may still be committing in IndexedDB; `SaveStore.read()`
      // waits for a read seeing that commit, so Continue restores what was on screen.
      if (!(await session.continueGame())) return this.msg.say('No saved game yet', false);
      this.scene.start(SCENE_KEYS.prep);
    } catch (error) {
      this.msg.say(error instanceof Error ? error.message : 'Could not load the save', false);
    }
  }

  private newGame(): void {
    // A stored save OR a load error (damaged/newer-version save still on disk) both mean a
    // destructive replace, so require the second click in both cases.
    const hasExisting = this.summary !== null || session.lastError !== null;
    if (hasExisting && !this.armedNewGame) {
      this.armedNewGame = true;
      this.newButton.setLabel('Erase & start?');
      return this.msg.say('Click again to replace the saved game', false);
    }
    session.newGame();
    void session.save();
    this.scene.start(SCENE_KEYS.prep);
  }

  private importSave(): void {
    const text = window.prompt('Paste your Nyan Noodle export string');
    if (!text) return;
    try {
      session.importString(text);
      void session.save();
      this.scene.start(SCENE_KEYS.prep);
    } catch (error) {
      this.msg.say(error instanceof Error ? error.message : 'Import failed', false);
    }
  }

  private async exportSave(): Promise<void> {
    // Export the live session when there is one (it is newer than the stored save after an
    // autosave failure); otherwise load the stored save to export.
    if (session.active) {
      this.copyExport(session.exportString());
      return;
    }
    try {
      if (!(await session.continueGame())) return this.msg.say('Nothing to export yet', false);
    } catch (error) {
      return this.msg.say(error instanceof Error ? error.message : 'Export failed', false);
    }
    this.copyExport(session.exportString());
  }

  private async copyExport(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.msg.say('Export string copied to clipboard');
    } catch {
      window.prompt('Copy your export string', text);
    }
  }

  private exposeDebugApi(): void {
    const api = {
      summary: () => this.summary,
      continueGame: () => this.continueGame(),
      newGame: () => this.newGame(),
      audio: () => audio.snapshot(),
      toggleAudioPanel: () => this.toggleAudioPanel(),
    };
    (window as unknown as { __nyanTitle: typeof api }).__nyanTitle = api;
  }
}
