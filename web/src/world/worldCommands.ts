/**
 * World commands from the browser (openspec world-one-object, task 4.1):
 * every view asks World for a change through world.command, naming the
 * entity on its own connection and generation and the value it saw. The
 * shared replica holds the pending value until World publishes the outcome.
 */

import {
  RUNTIME_GROUPING_DEFAULT,
  RUNTIME_GROUPING_SETTING_KEY,
  type RuntimeGrouping,
} from "../../../shared/hostGrouping";
import { bridge } from "../api";
import { store } from "../store";
import { provideRuntimeGroupingControl } from "./runtimeGrouping";
import { worldRuntimeStore } from "./runtimeStore";
import {
  inProgress,
  parseWorldCommands,
  type WorldCommand,
  type WorldCommandEntity,
} from "./worldReplica";

/** A room on its own connection and the generation it was observed in. */
export type WorldCommandRoom = {
  connectionId: string;
  generation: number;
  workspaceId: string;
};

const newId = () =>
  typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

type Noun = "room" | "tab" | "agent";
const TITLE: Record<Noun, string> = {
  room: "Room rename failed",
  tab: "Tab rename failed",
  agent: "Agent rename failed",
};

/** Why World did not make the change, or null when it did (or still may). */
function outcomeFailure(outcome: WorldCommand | null, noun: Noun) {
  if (!outcome) return "World restarted before it saw the result; look again.";
  if (inProgress(outcome)) return null;
  if (outcome.state === "refused" || outcome.state === "failed")
    return outcome.detail ?? `World did not rename the ${noun}.`;
  if (outcome.state === "uncertain")
    return (
      outcome.detail ?? `World could not tell whether the ${noun} was renamed.`
    );
  if (outcome.observed !== outcome.value)
    return outcome.detail ?? `The ${noun} shows another name.`;
  return null;
}

/** Tell the person when World did not make the change they asked for. */
function reportOutcome(outcome: WorldCommand | null, noun: Noun) {
  const detail = outcomeFailure(outcome, noun);
  if (detail) store.notify({ kind: "error", message: TITLE[noun], detail });
}

/**
 * Rename a room, tab or agent through World. `expected` is the name the
 * person saw; World refuses if it changed since. Answers why World refused
 * at once, or null; a later outcome is reported as a notice. `inline`
 * waits for World's outcome and answers why it did not rename, or null,
 * to the caller instead of a notice.
 */
async function renameThroughWorld(
  entity: WorldCommandEntity,
  expected: string,
  value: string,
  inline = false,
): Promise<string | null> {
  const noun = entity.kind;
  const command: WorldCommand = {
    id: newId(),
    entity,
    field: "name",
    expected,
    value,
    state: "accepted",
  };
  const { promise: settled, resolve: outcome } = Promise.withResolvers<
    string | null
  >();
  const held = worldRuntimeStore.holdPending(command, (answer) =>
    inline
      ? outcome(outcomeFailure(answer, noun))
      : reportOutcome(answer, noun),
  );
  let reply: unknown;
  try {
    reply = await bridge.call(
      "world.command",
      {
        id: command.id,
        entity: command.entity,
        field: command.field,
        expected,
        value,
      },
      30_000,
    );
  } catch (cause) {
    held.release();
    const detail = cause instanceof Error ? cause.message : String(cause);
    if (!inline) store.notify({ kind: "error", message: TITLE[noun], detail });
    return detail;
  }
  const [answer] = parseWorldCommands([reply]);
  if (answer?.state === "stored" || (answer && inProgress(answer))) {
    // Held until a publication carries the outcome, so no view shows the
    // old name in between.
    held.answered();
    return inline && answer.state !== "stored" ? settled : null;
  }
  // Refused before anything changed: show the observed name again.
  held.release();
  if (!inline) reportOutcome(answer ?? null, noun);
  return outcomeFailure(answer ?? null, noun);
}

/**
 * Rename a room through World. `expected` is the name the person saw; World
 * refuses if the room's name changed since.
 */
export function renameRoomThroughWorld(
  room: WorldCommandRoom,
  expected: string,
  value: string,
) {
  return renameThroughWorld(
    {
      kind: "room",
      connection_id: room.connectionId,
      generation: room.generation,
      room_id: room.workspaceId,
    },
    expected,
    value,
  );
}

/** The connection as every view shows it now (pending names included). */
const shown = (connectionId: string) =>
  worldRuntimeStore
    .get()
    .connections.find((each) => each.connectionId === connectionId);

/**
 * Rename a tab through World: the tab's agent when it seats exactly one,
 * else the runtime's tab (world-one-object 5.2). The name and generation
 * are the ones every view shows.
 */
export async function renameTabThroughWorld(
  connectionId: string,
  tabId: string,
  value: string,
  inline = false,
) {
  const connection = shown(connectionId);
  const tab = connection?.snapshot?.tabs.find((each) => each.tab_id === tabId);
  if (!connection || !tab) {
    const detail = "World has not seen that tab; look again.";
    if (!inline) store.notify({ kind: "error", message: TITLE.tab, detail });
    return detail;
  }
  return renameThroughWorld(
    {
      kind: "tab",
      connection_id: connectionId,
      generation: connection.generation,
      tab_id: tabId,
    },
    tab.name ?? tab.label,
    value,
    inline,
  );
}

/**
 * Change World's "Group runtimes" setting. A choice only sets a value, so
 * World accepts it even if another browser changed the setting since
 * `expected` was shown, records both in its change history and publishes
 * the result; every view follows the publication. Nothing is held here.
 */
async function setRuntimeGroupingThroughWorld(
  expected: RuntimeGrouping | null,
  value: RuntimeGrouping,
) {
  const failed = (detail: string) =>
    store.notify({
      kind: "error",
      message: "Group runtimes was not changed",
      detail,
    });
  try {
    const reply = (await bridge.call(
      "world.command",
      {
        id: newId(),
        entity: { kind: "setting", key: RUNTIME_GROUPING_SETTING_KEY },
        field: "value",
        expected,
        value,
      },
      30_000,
    )) as { state?: unknown; detail?: unknown } | null;
    if (reply?.state !== "stored")
      failed(
        typeof reply?.detail === "string"
          ? reply.detail
          : "World did not store the setting.",
      );
  } catch (cause) {
    failed(cause instanceof Error ? cause.message : String(cause));
  }
}

/** Give the Settings control World's published grouping and its command. */
export function installRuntimeGroupingControl() {
  const published = () => worldRuntimeStore.get().hostGrouping?.grouping;
  provideRuntimeGroupingControl({
    get: () => published() ?? RUNTIME_GROUPING_DEFAULT,
    subscribe: (listener) => {
      const off = worldRuntimeStore.subscribe(listener);
      return () => void off();
    },
    set: (value) =>
      void setRuntimeGroupingThroughWorld(published() ?? null, value),
  });
}
