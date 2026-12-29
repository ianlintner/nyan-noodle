/** One owner for what may take input: the catalogue, the settings sheet, or a phase tray. */
export type TrayPhase = 'title' | 'morning' | 'service' | 'closing';

export type Trays = {
  readonly title: boolean;
  readonly morning: boolean;
  readonly closing: boolean;
};

/** `covered` is true while a modal is open, or just after the catalogue closed. */
export function traysFor(phase: TrayPhase, covered: boolean): Trays {
  return {
    title: phase === 'title' && !covered,
    morning: phase === 'morning' && !covered,
    closing: phase === 'closing' && !covered,
  };
}

/** Trays stay away this long so the second tap on Close cannot start a day or skip one. */
export const TRAY_HOLD_MS = 350;

type Toggle = { setVisible(v: boolean): void };
export type ModalParts = {
  readonly catalog?: { setOpen(v: boolean): void };
  readonly settings?: Toggle & { readonly open: boolean; toggle(): void };
  readonly title?: Toggle;
  readonly morning?: Toggle;
  readonly coaster?: Toggle;
};

export function createModalOwner(
  parts: () => ModalParts,
  phase: () => TrayPhase,
  now: () => number = () => performance.now(),
) {
  let catalogOpen = false;
  let holdUntil = 0;
  let applied = '';
  const sync = (): void => {
    const p = parts();
    const at = phase();
    if (catalogOpen && at === 'service') setCatalog(false);
    const covered = catalogOpen || !!p.settings?.open || now() < holdUntil;
    const key = `${at}:${covered}`;
    if (key === applied) return;
    applied = key;
    const trays = traysFor(at, covered);
    p.title?.setVisible(trays.title);
    p.morning?.setVisible(trays.morning);
    p.coaster?.setVisible(trays.closing);
  };
  const setCatalog = (v: boolean): void => {
    catalogOpen = v;
    const p = parts();
    if (v) p.settings?.setVisible(false);
    p.catalog?.setOpen(v);
    sync();
  };
  return {
    sync,
    openCatalog: (): void => setCatalog(true),
    closeCatalog(): void {
      holdUntil = now() + TRAY_HOLD_MS;
      setCatalog(false);
    },
    toggleSettings(): void {
      if (catalogOpen) setCatalog(false);
      parts().settings?.toggle();
      sync();
    },
  };
}
