// The Town's keys, from the shared table (rules/townKeys.js) as the app spells
// a key press. They are heard inside the focused Town only, never in
// keys.json: there a letter would be taken from every terminal and text box.
import { TOWN_KEYS, TOWN_PLAY_KEYS } from "./rules/townKeys.js";

const NAMES = {
  Enter: "enter",
  Slash: "/",
  Escape: "escape",
};

const ALL = { ...TOWN_KEYS, ...TOWN_PLAY_KEYS };

/** "Shift+N" as the app writes a keystroke: "shift-n". */
export function spelled(binding) {
  return binding
    .split("+")
    .map((part) => NAMES[part] ?? part.toLowerCase())
    .join("-");
}

const BY_KEY = new Map(
  Object.entries(ALL).flatMap(([id, bindings]) =>
    bindings.map((one) => [spelled(one), id]),
  ),
);

/**
 * Which action a key press means, or null. While a text field has the
 * keyboard (Find, the Library's or the Apartments' search: anything but the
 * Town itself) only Escape is the Town's, and every letter is typed.
 */
export function actionOf(event, typing) {
  const id = BY_KEY.get(event.keystroke) ?? null;
  if (typing) return id === "play.back" ? id : null;
  return id;
}

/** The key printed for an action, for the card. */
export const keyText = (id) => (id ? (ALL[id] ?? [])[0] : "") ?? "";
