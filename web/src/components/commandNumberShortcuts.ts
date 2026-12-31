/**
 * The command box's number keys (CommandCombobox.tsx): each of the first
 * nine rows runs with its own key, as its row shows.
 */
import { SHORTCUT_NUMBERS } from "../shortcutBindings";
import { shortcutMatches } from "../shortcutPreferences";

type CommandNumberShortcutModifiers = Pick<
  KeyboardEvent,
  "altKey" | "code" | "ctrlKey" | "key" | "metaKey" | "shiftKey"
>;

type CommandNumberShortcutEvent = CommandNumberShortcutModifiers &
  Pick<KeyboardEvent, "preventDefault" | "repeat" | "stopPropagation">;

/** @internal */
export function commandNumberShortcutIndex(
  event: CommandNumberShortcutModifiers,
) {
  const number = SHORTCUT_NUMBERS.find((n) =>
    shortcutMatches(event, `command.${n}`),
  );
  return number === undefined ? null : number - 1;
}

export function commandNumberedActions<T>(
  groups: readonly { actions: readonly T[] }[],
) {
  return groups.flatMap((group) => group.actions).slice(0, 9);
}

/** @internal */
export function commandNumberShortcutTarget<T>(
  event: CommandNumberShortcutModifiers,
  actions: readonly T[],
) {
  const index = commandNumberShortcutIndex(event);
  return index === null ? null : (actions[index] ?? null);
}

export function runCommandNumberShortcut<T>(
  event: CommandNumberShortcutEvent,
  actions: readonly T[],
  runAction: (action: T) => void,
) {
  if (event.repeat) return false;
  const action = commandNumberShortcutTarget(event, actions);
  if (action === null) return false;
  event.preventDefault();
  event.stopPropagation();
  runAction(action);
  return true;
}
