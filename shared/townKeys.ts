/**
 * Town's keys, in web's shortcut spelling ("Shift+N"). `TOWN_KEYS` are the
 * web Town's defaults (web/src/shortcutBindings.ts spreads them, and a person
 * may change them there); the Herdr app's Town reads them as they are, with
 * `TOWN_PLAY_KEYS`, the keys of its action card, Find and one step back.
 *
 * No imports: `bun run herdr-app:build` writes it into the app's mod as JS.
 */

export const TOWN_KEYS = {
  // Town has no text entry: its keys are plain letters, ignored while typing.
  "town.next": ["N"],
  "town.previous": ["Shift+N"],
} satisfies Record<string, string[]>;

/** The app's Town: what it does with the selection, and moving about. */
export const TOWN_PLAY_KEYS = {
  "play.terminal": ["T"],
  "play.open": ["Enter"],
  "play.move": ["M"],
  "play.find": ["Slash"],
  "play.back": ["Escape"],
} satisfies Record<string, string[]>;
