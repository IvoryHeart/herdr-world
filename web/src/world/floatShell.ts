import { runtimeHas } from "../../../shared/runtimeAbilities";
import { useSyncExternalStore } from "react";
import { bridge } from "../api";
import { pluginActionShortcutFor } from "../pluginActionShortcuts";
import { operationalStore } from "../store/operations";
import type { WorldRuntimeConnection } from "./runtimeStore";
import type { WorldLeafObject } from "./worldObject";

/**
 * The room's floating shell, on whichever runtime the agent runs.
 *
 * - On the TUI (herdr) it is the Herdr Float plugin's popup: World invokes the
 *   plugin's own toggle in the agent's Space, and the popup shows over World
 *   as every Herdr popup does (`PopupOverlay`).
 * - On herdr-core, which has no plugins or popups, it is World's own float
 *   shell (`world.float.*`): one per room, in the agent's folder, kept running
 *   while hidden, shown here by `FloatShellOverlay`.
 */
export type FloatShellTarget = {
  connectionId: string;
  generation: number;
  /** The agent (`tN`) whose room and folder the shell belongs to. */
  terminalId: string;
  /** That agent's room (its World workspace), rechecked on every open. */
  room: string;
  /** The agent's name, shown in the shell's title. */
  label: string;
};

/** The connection's current generation while it is ready, else null. */
export type FloatShellAuthority = (connectionId: string) => number | null;

/**
 * Authority for reopening a core connection's float shell, from World's read
 * model (where core connections and their agents live): its current
 * generation, never the one a closed view kept.
 */
export function coreAuthorityFrom(store: {
  get(): { connections: readonly WorldRuntimeConnection[] };
}): FloatShellAuthority {
  return (connectionId) => {
    const connection = store
      .get()
      .connections.find((each) => each.connectionId === connectionId);
    return connection !== undefined &&
      runtimeHas(connection.support ?? connection.runtime, "terminalSeat") &&
      connection.state === "ready" &&
      !connection.stale
      ? connection.generation
      : null;
  };
}

const NO_AUTHORITY: FloatShellAuthority = () => null;
let authority = NO_AUTHORITY;

/**
 * World's read model (`WorldFoundationApp`) provides where Open again takes
 * its authority; without it, a closed view cannot reopen.
 */
export function provideFloatShellAuthority(next: FloatShellAuthority) {
  authority = next;
  return () => {
    if (authority === next) authority = NO_AUTHORITY;
  };
}

export const floatShellAuthority: FloatShellAuthority = (connectionId) =>
  authority(connectionId);

let target: FloatShellTarget | null = null;
const listeners = new Set<() => void>();

function publish(next: FloatShellTarget | null) {
  target = next;
  for (const listener of listeners) listener();
}

export function hideFloatShell() {
  publish(null);
}

export function floatShellTarget() {
  return target;
}

export function useFloatShellTarget(): FloatShellTarget | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => target,
  );
}

/** Whether `leaf` is an agent whose room can have a floating shell. */
export function canOpenRoomShell(leaf: WorldLeafObject | null | undefined) {
  return Boolean(
    leaf &&
      !leaf.stale &&
      runtimeHas(leaf.support ?? leaf.runtime, "start") &&
      (leaf.actionable ||
        runtimeHas(leaf.support ?? leaf.runtime, "terminalSeat")),
  );
}

/** How the TUI's Herdr Float is reached; tests replace it. */
export type HerdrFloatRoute = {
  watchPopups(connectionId: string, generation: number): Promise<unknown>;
  toggle(
    connectionId: string,
    generation: number,
    context: Record<string, unknown>,
  ): Promise<unknown>;
};

const herdrFloat: HerdrFloatRoute = {
  // The popup observer of a connection runs once someone watches it; this
  // browser may never have looked at this agent's host before.
  watchPopups: (connectionId, generation) =>
    bridge
      .connection(connectionId, generation)
      .call("terminal.watch_popup", {}),
  // The same qualified toggle as the Ctrl+Alt+F shortcut.
  toggle: (connectionId, generation, context) => {
    const action = pluginActionShortcutFor("plugin.herdrFloat.toggle");
    return operationalStore({
      connectionId,
      runtimeGeneration: generation,
    }).togglePluginPopup(action.pluginId, action.actionId, context);
  },
};

/** Opens (or, on the TUI, toggles) the floating shell of `leaf`'s room. */
export async function openRoomShell(
  leaf: WorldLeafObject,
  route: HerdrFloatRoute = herdrFloat,
): Promise<void> {
  if (!runtimeHas(leaf.support ?? leaf.runtime, "start"))
    throw new Error(leaf.viewOnly ?? "Starting a shell is unavailable");
  if (runtimeHas(leaf.support ?? leaf.runtime, "terminalSeat")) {
    publish({
      connectionId: leaf.connectionId,
      generation: leaf.generation,
      terminalId: leaf.pane.terminal_id,
      room: leaf.workspaceId,
      label: leaf.label,
    });
    return;
  }
  await route.watchPopups(leaf.connectionId, leaf.generation).catch(() => null);
  await route.toggle(leaf.connectionId, leaf.generation, {
    workspace_id: leaf.workspaceId,
    focused_pane_cwd: leaf.pane.foreground_cwd ?? leaf.pane.cwd,
  });
}
