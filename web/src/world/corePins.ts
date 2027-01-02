import { runtimeHas } from "../../../shared/runtimeAbilities";
import { useState, useSyncExternalStore } from "react";
import { tabCardKey } from "../../../shared/terminalColor";
import { pinThroughWorld } from "./worldCommands";
import { worldTabPinned } from "./worldPins";
import {
  worldRuntimeStore,
  type WorldRuntimeConnection,
  type WorldRuntimeState,
} from "./runtimeStore";

/**
 * One pin for herdr-core agents, shared with Herdr's apps (desktop app
 * `docs/labels.md`): an agent is pinned while its `herdr.pinned` label is
 * set, in every client. World's desk and card pins for a core tab are that
 * label, and pinned goes first: a pinned desk takes its room's first seats in
 * Town, a pinned card the first places by its workspace on Board.
 *
 * A desk (a core tab) is pinned while any of its terminals is. World
 * publishes that pin and writes it (server/src/service/world-pins.ts);
 * this only finds a core agent's tab for its peek's pin button.
 */

export type CoreTabPin = {
  connectionId: string;
  generation: number;
  tabId: string;
  /** World observes this core now: pins can be written. */
  live: boolean;
  pinned: boolean;
  members: readonly { terminal: string; agent: boolean; pinned: boolean }[];
};

/** Core tabs by their Board card key (the key desk pins and colours use). */
export type CorePins = ReadonlyMap<string, CoreTabPin>;

const NO_PINS: CorePins = new Map();

/** Every observed core tab's pin, by card key. Stale hosts keep their last
 * observed pins for display, marked not live. */
export function corePinsOf(
  connections: readonly WorldRuntimeConnection[],
): CorePins {
  let pins: Map<string, CoreTabPin> | null = null;
  for (const connection of connections) {
    const snapshot = connection.snapshot;
    if (
      !runtimeHas(connection.support ?? connection.runtime, "sharedLayout") ||
      !snapshot
    )
      continue;
    const live = connection.state === "ready" && !connection.stale;
    const workspaceIds = new Set(
      snapshot.workspaces.map((workspace) => workspace.workspace_id),
    );
    for (const tab of snapshot.tabs) {
      const members = snapshot.panes
        .filter(
          (pane) =>
            pane.tab_id === tab.tab_id &&
            pane.workspace_id === tab.workspace_id,
        )
        .map((pane) => ({
          terminal: pane.pane_id,
          agent: Boolean(pane.agent),
          pinned: pane.favourite === true,
        }));
      (pins ??= new Map()).set(
        tabCardKey(connection.connectionId, tab.tab_id, workspaceIds),
        {
          connectionId: connection.connectionId,
          generation: connection.generation,
          tabId: tab.tab_id,
          live,
          pinned: members.some((member) => member.pinned),
          members,
        },
      );
    }
  }
  return pins ?? NO_PINS;
}

let lastState: WorldRuntimeState | null = null;
let lastPins: CorePins = NO_PINS;
/** The core pins World observes now (one derivation per runtime revision). */
export function currentCorePins(): CorePins {
  const state = worldRuntimeStore.get();
  if (state !== lastState) {
    lastState = state;
    const next = corePinsOf(state.connections);
    lastPins = samePins(lastPins, next) ? lastPins : next;
  }
  return lastPins;
}

function samePins(a: CorePins, b: CorePins) {
  if (a.size !== b.size) return false;
  for (const [key, pin] of b) {
    const was = a.get(key);
    if (
      !was ||
      was.pinned !== pin.pinned ||
      was.live !== pin.live ||
      was.generation !== pin.generation ||
      was.members.length !== pin.members.length ||
      was.members.some(
        (member, index) =>
          member.terminal !== pin.members[index]!.terminal ||
          member.agent !== pin.members[index]!.agent ||
          member.pinned !== pin.members[index]!.pinned,
      )
    )
      return false;
  }
  return true;
}

function useCorePins(): CorePins {
  return useSyncExternalStore(
    worldRuntimeStore.subscribe,
    currentCorePins,
    currentCorePins,
  );
}

/** The core tab holding a core agent's terminal (its desk and card). */
export function coreTabPinOf(
  core: CorePins,
  connectionId: string,
  terminal: string,
): CoreTabPin | null {
  for (const pin of core.values())
    if (
      pin.connectionId === connectionId &&
      pin.members.some((member) => member.terminal === terminal)
    )
      return pin;
  return null;
}

/**
 * A core agent's pin as a peek shows it: its desk's one pin, as World
 * publishes it (shared with Herdr's apps), changed through World. While
 * World holds the change, the replica shows it and the button waits.
 */
export function useCoreAgentPin(
  target: { connectionId: string; terminal: string } | null,
) {
  const core = useCorePins();
  const pin = target
    ? coreTabPinOf(core, target.connectionId, target.terminal)
    : null;
  const pinned = useSyncExternalStore(
    worldRuntimeStore.subscribe,
    () => (pin ? worldTabPinned(pin.connectionId, pin.tabId) : false),
    () => (pin ? worldTabPinned(pin.connectionId, pin.tabId) : false),
  );
  const [pending, setPending] = useState(false);
  const toggle = () => {
    if (!pin || pending) return;
    setPending(true);
    void pinThroughWorld(
      { kind: "tab", connectionId: pin.connectionId, tabId: pin.tabId },
      !pinned,
    ).finally(() => setPending(false));
  };
  return { pinned, pending, live: pin?.live ?? false, toggle };
}
