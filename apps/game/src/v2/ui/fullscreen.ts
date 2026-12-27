/**
 * Full screen for the new version. The hub can put the game's iframe itself
 * into full screen, in which case the iframe's own document has no
 * fullscreenElement: ask the parent page (this page, then the hub) before
 * offering to enter it again.
 *
 * Keep these helpers in sync with apps/game/src/display/fullscreen.ts (the
 * original version). It cannot be imported directly: that module also owns
 * v1 scene buttons and the v1 theme.
 */
function documents(): Document[] {
  const docs = [document];
  try {
    if (window.parent !== window) docs.push(window.parent.document);
  } catch {
    // A cross-origin page cannot be read; only this document counts.
  }
  return docs;
}

function fullscreenOwner(): Document | undefined {
  return documents().find((doc) => Boolean(doc.fullscreenElement));
}

/** iPhones have no full screen for web pages, so no button is offered there. */
export function fullscreenAvailable(): boolean {
  return document.fullscreenEnabled === true;
}

/** Enter or leave full screen. A browser refusal leaves the game as it was. */
export function toggleFullscreen(): void {
  const owner = fullscreenOwner();
  const change = owner ? owner.exitFullscreen() : document.documentElement.requestFullscreen?.();
  void change?.catch(() => undefined);
}

export function isFullscreen(): boolean {
  return fullscreenOwner() !== undefined;
}

/**
 * Subscribe to full screen changes anywhere in the frame chain. The callback
 * can repaint or rebuild a labelled button with the current mode.
 */
export function watchFullscreen(update: () => void): () => void {
  const watched = documents();
  for (const doc of watched) doc.addEventListener('fullscreenchange', update);
  update();
  return () => {
    for (const doc of watched) doc.removeEventListener('fullscreenchange', update);
  };
}
