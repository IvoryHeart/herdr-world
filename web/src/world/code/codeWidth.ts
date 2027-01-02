import { worldLocalStorage } from "../../browserStorage";

/**
 * Below this window width Code starts with World's navigator and its own
 * rail folded, leaving VS Code the room (#1942); the owner's own choice,
 * once made, is kept.
 */
export const CODE_WIDE_MIN_WIDTH = 1600;

const NAVIGATOR_KEY = "code.navigator";

/** Whether Code folds World's navigator: the last choice, else the width. */
export function readCodeNavigatorHidden(width = window.innerWidth): boolean {
  try {
    const saved = worldLocalStorage.getItem(NAVIGATOR_KEY);
    if (saved === "open") return false;
    if (saved === "closed") return true;
  } catch {
    // Storage off: fall back to the width.
  }
  return width < CODE_WIDE_MIN_WIDTH;
}

export function writeCodeNavigatorHidden(hidden: boolean) {
  try {
    worldLocalStorage.setItem(NAVIGATOR_KEY, hidden ? "closed" : "open");
  } catch {
    // Storage off: the choice lasts for this page.
  }
}
