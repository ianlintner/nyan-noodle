import { describe, expect, it } from 'vitest';
import { createModalOwner, TRAY_HOLD_MS, type TrayPhase } from './modalOwner';

function rig() {
  const shown = { title: false, morning: true, coaster: false, catalog: false, settings: false };
  const tray = (key: 'title' | 'morning' | 'coaster') => ({
    setVisible: (v: boolean) => void (shown[key] = v),
  });
  const at = { phase: 'morning' as TrayPhase, ms: 1000 };
  const parts = {
    title: tray('title'),
    morning: tray('morning'),
    coaster: tray('coaster'),
    catalog: { setOpen: (v: boolean) => void (shown.catalog = v) },
    settings: {
      get open() {
        return shown.settings;
      },
      setVisible: (v: boolean) => void (shown.settings = v),
      toggle: () => void (shown.settings = !shown.settings),
    },
  };
  const owner = createModalOwner(
    () => parts,
    () => at.phase,
    () => at.ms,
  );
  owner.sync();
  return { owner, shown, at };
}

describe('one modal owner (NN-G4.4)', () => {
  it('covers the morning tray with the catalogue or settings, never both', () => {
    const { owner, shown } = rig();
    owner.openCatalog();
    expect(shown).toMatchObject({ catalog: true, settings: false, morning: false });
    owner.toggleSettings();
    expect(shown).toMatchObject({ catalog: false, settings: true, morning: false });
    owner.openCatalog();
    expect(shown).toMatchObject({ catalog: true, settings: false, morning: false });
  });

  it('gives the closing report back only after the hold, so a second tap on Close misses', () => {
    const { owner, shown, at } = rig();
    at.phase = 'closing';
    owner.sync();
    owner.openCatalog();
    expect(shown.coaster).toBe(false);
    owner.closeCatalog();
    expect(shown.coaster).toBe(false);
    at.ms += TRAY_HOLD_MS;
    owner.sync();
    expect(shown.coaster).toBe(true);
  });

  it('closes the catalogue when a day starts', () => {
    const { owner, shown, at } = rig();
    owner.openCatalog();
    at.phase = 'service';
    owner.sync();
    expect(shown).toMatchObject({ catalog: false, morning: false, coaster: false });
  });
});
