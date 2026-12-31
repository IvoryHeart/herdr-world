import { isValidElement, useLayoutEffect, useMemo, useRef } from "react";
import type {
  ActionDefinition,
  CommandExtension,
} from "../components/CommandCombobox";

/**
 * What the command box and Settings show of an extension: its context,
 * selection, placeholder and every action's words, shortcut, icon and
 * disabled reason. Not its functions.
 * @internal Exported for its unit test.
 */
export function commandExtensionSignature(extension: CommandExtension) {
  return JSON.stringify([
    extension.context?.connectionId ?? null,
    extension.context?.runtimeGeneration ?? null,
    extension.captureKey,
    extension.selectedId ?? null,
    extension.placeholder ?? null,
    !!extension.showNode,
    extension.groups.map((group) => [
      group.heading,
      group.page ?? null,
      group.actions.map((action) => [
        action.key,
        action.title,
        action.detail ?? null,
        action.shortcut ?? null,
        action.keywords ?? null,
        !!action.danger,
        action.disabledReason ?? null,
        action.score ?? null,
        typeof action.stay === "function" ? "fn" : (action.stay ?? null),
        action.secondary?.label ?? null,
        elementName(action.icon),
        elementName(action.trailing),
      ]),
    ]),
  ]);
}

function elementName(node: unknown): string | null {
  if (!isValidElement(node)) return node == null ? null : String(node);
  const type = node.type as
    | string
    | { displayName?: string; name?: string }
    | undefined;
  return typeof type === "string"
    ? type
    : (type?.displayName ?? type?.name ?? "?");
}

function latestAction(
  latest: { current: CommandExtension },
  key: string,
): ActionDefinition | undefined {
  for (const group of latest.current.groups)
    for (const action of group.actions) if (action.key === key) return action;
  return undefined;
}

/**
 * The extension with every function reading `latest` when called, so it
 * stays right after the extension it was made from has been replaced.
 * @internal Exported for its unit test.
 */
export function steadyCommandExtension(
  extension: CommandExtension,
  latest: { current: CommandExtension },
): CommandExtension {
  return {
    ...extension,
    showNode: extension.showNode
      ? (nodeId) => latest.current.showNode?.(nodeId)
      : undefined,
    groups: extension.groups.map((group) => ({
      ...group,
      actions: group.actions.map((action) => ({
        ...action,
        run: () => latestAction(latest, action.key)?.run(),
        secondary: action.secondary
          ? {
              label: action.secondary.label,
              run: () => latestAction(latest, action.key)?.secondary?.run(),
            }
          : undefined,
        stay:
          typeof action.stay === "function"
            ? () => {
                const stay = latestAction(latest, action.key)?.stay;
                return typeof stay === "function" ? stay() : !!stay;
              }
            : action.stay,
      })),
    })),
  };
}

/**
 * A view's command-box extension that changes only when what the box or
 * Settings shows of it changes. A view rebuilds its extension on every World
 * revision; handing each one to the shell rendered the whole page again in
 * the same task (#1749). The functions run the newest extension's.
 */
export function useSteadyCommandExtension(extension: CommandExtension) {
  const latest = useRef(extension);
  useLayoutEffect(() => {
    latest.current = extension;
  }, [extension]);
  const signature = commandExtensionSignature(extension);
  // The signature stands for the extension's shown content.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => steadyCommandExtension(extension, latest), [signature]);
}
