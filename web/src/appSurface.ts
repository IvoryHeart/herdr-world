import type { SourceFileLink } from "./sourceFileLinks";
import { shortcutMatches } from "./shortcutPreferences";
import { SHORTCUT_NUMBERS } from "./shortcutBindings";
import {
  type InspectorView,
  type WorkspaceInspectorState,
} from "./workspaceResource";

export function tabShortcutIndex(e: KeyboardEvent) {
  const number = SHORTCUT_NUMBERS.find((n) => shortcutMatches(e, `tab.${n}`));
  return number === undefined ? null : number - 1;
}

export function appShouldHandleGlobalShortcut(
  operationalShortcutsEnabled: boolean,
  event: Pick<KeyboardEvent, "defaultPrevented" | "isComposing" | "keyCode">,
) {
  return (
    operationalShortcutsEnabled &&
    !event.defaultPrevented &&
    !event.isComposing &&
    event.keyCode !== 229
  );
}

export function terminalPresentationTarget(
  spacesOperational: boolean,
  inspector: Pick<
    WorkspaceInspectorState,
    "open" | "view" | "originPaneId"
  > | null,
  floating: boolean,
): "spaces" | "inspector" | "floating" | null {
  if (spacesOperational) return "spaces";
  if (floating) return "floating";
  if (
    inspector?.open &&
    inspector.view === "terminal" &&
    inspector.originPaneId
  ) {
    return "inspector";
  }
  return null;
}

export function focusExplicitSpacesTab(
  tabId: string,
  resume: ((tabId: string) => void) | undefined,
  focus: (tabId: string) => void | Promise<unknown>,
) {
  resume?.(tabId);
  return focus(tabId);
}

export type SpacesTabWindow = { tabId: string; portal: Element | null };

export type WorkspaceSurfaceSelection = {
  signal?: AbortSignal;
  agentSessionId?: string;
  file?: SourceFileLink;
  view?: InspectorView;
  connectionId: string;
  runtimeGeneration: number;
  workspaceId: string;
  paneId?: string;
};

export type WorkspaceSurfaceInspectorControl = {
  view: InspectorView;
  availableViews: readonly InspectorView[];
  onViewChange(view: InspectorView): void;
};
