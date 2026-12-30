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
import { interestKey, type StoredInterest } from "../../../shared/interest";
import { terminalKey } from "../../../shared/relations";
import {
  hostColorKey,
  tabCardKey,
  workspaceColorKey,
} from "../../../shared/terminalColor";
import { bridge } from "../api";
import { store } from "../store";
import { provideRuntimeGroupingControl } from "./runtimeGrouping";
import { provideNetworkAccessControl } from "./networkAccessControl";
import { provideVaultStatus } from "./vaultStatusControl";
import { NETWORK_ACCESS_SETTING_KEY } from "../../../shared/networkAccess";
import { worldRuntimeStore } from "./runtimeStore";
import { worldRoomPinned, worldTabPinned } from "./worldPins";
import {
  decodeOrder,
  encodeOrder,
  roomOrder,
  tabOrder,
} from "../../../shared/worldOrder";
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

/** A fresh command ID. */
export const newId = () =>
  typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

type Noun = WorldCommandEntity["kind"];
type Field = WorldCommand["field"];
const capital = (noun: Noun) => noun[0]!.toUpperCase() + noun.slice(1);
/** What a colour, status or look command changes, in plain words. */
const OWN: Partial<Record<Field, string>> = {
  colour: "colour",
  status_text: "status",
  look: "look",
  interest: "interest",
};
const title = (noun: Noun, field: Field, value: string) =>
  field === "same_as"
    ? "The agent was not confirmed"
    : field === "ended"
      ? "The agent was not ended"
      : field === "name"
        ? `${capital(noun)} rename failed`
        : field === "pinned"
          ? `${capital(noun)} was not ${value === "true" ? "pinned" : "unpinned"}`
          : `${capital(noun)} ${OWN[field]} was not changed`;
const verb = (field: Field, value: string) =>
  field === "same_as"
    ? "confirm"
    : field === "ended"
      ? "end"
      : field === "name"
        ? "rename"
        : field === "pinned"
          ? value === "true"
            ? "pin"
            : "unpin"
          : `change the ${OWN[field]} of`;
const done = (field: Field, value: string) =>
  field === "same_as"
    ? "confirmed"
    : field === "ended"
      ? "ended"
      : field === "name"
        ? "renamed"
        : field === "pinned"
          ? value === "true"
            ? "pinned"
            : "unpinned"
          : "changed";

/** Why World did not make the change, or null when it did (or still may). */
function outcomeFailure(
  outcome: WorldCommand | null,
  noun: Noun,
  field: Field,
  value: string,
) {
  if (!outcome) return "World restarted before it saw the result; look again.";
  if (inProgress(outcome)) return null;
  if (outcome.state === "refused" || outcome.state === "failed")
    return outcome.detail ?? `World did not ${verb(field, value)} the ${noun}.`;
  if (outcome.state === "uncertain")
    return (
      outcome.detail ??
      `World could not tell whether the ${noun} was ${done(field, value)}.`
    );
  if (outcome.observed !== outcome.value)
    return (
      outcome.detail ??
      (field === "same_as" || field === "ended"
        ? `The ${noun} was not ${done(field, value)}.`
        : field === "name"
          ? `The ${noun} shows another name.`
          : field === "pinned"
            ? `The ${noun} was not ${done(field, value)}.`
            : `The ${noun} shows another ${OWN[field]}.`)
    );
  return null;
}

/**
 * Change a room's, tab's or agent's field through World. `expected` is the
 * value the person saw; World refuses if it changed since. Answers why
 * World refused at once, or null; a later outcome is reported as a notice.
 * `inline` waits for World's outcome and answers why it did not change, or
 * null, to the caller instead of a notice.
 */
async function commandThroughWorld(
  entity: WorldCommandEntity,
  field: Field,
  expected: string,
  value: string,
  inline = false,
): Promise<string | null> {
  const noun = entity.kind;
  // A value this browser or World still has in progress is the one World
  // compares against.
  if (field !== "name" && field !== "pinned")
    expected = worldRuntimeStore.pendingValue(entity, field) ?? expected;
  const failure = (answer: WorldCommand | null) =>
    outcomeFailure(answer, noun, field, value);
  const notify = (detail: string) =>
    store.notify({
      kind: "error",
      message: title(noun, field, value),
      detail,
    });
  const reportOutcome = (answer: WorldCommand | null) => {
    const detail = failure(answer);
    if (detail) notify(detail);
  };
  const command: WorldCommand = {
    id: newId(),
    entity,
    field,
    expected,
    value,
    state: "accepted",
  };
  const { promise: settled, resolve: outcome } = Promise.withResolvers<
    string | null
  >();
  const held = worldRuntimeStore.holdPending(command, (answer) =>
    inline ? outcome(failure(answer)) : reportOutcome(answer),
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
    if (!inline) notify(detail);
    return detail;
  }
  const [answer] = parseWorldCommands([reply]);
  if (answer?.state === "stored" || (answer && inProgress(answer))) {
    // Held until a publication carries the outcome, so no view shows the
    // old value in between.
    held.answered();
    return inline && answer.state !== "stored" ? settled : null;
  }
  // Refused before anything changed: show the observed value again.
  held.release();
  if (!inline) reportOutcome(answer ?? null);
  return failure(answer ?? null);
}

const renameThroughWorld = (
  entity: WorldCommandEntity,
  expected: string,
  value: string,
  inline = false,
) => commandThroughWorld(entity, "name", expected, value, inline);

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
    if (!inline)
      store.notify({
        kind: "error",
        message: title("tab", "name", ""),
        detail,
      });
    return detail;
  }
  return renameThroughWorld(
    {
      kind: "tab",
      connection_id: connectionId,
      generation: connection.generation,
      tab_id: tabId,
    },
    tab.name ?? "",
    value,
    inline,
  );
}

/** A host, room or tab whose colour a view shows. */
export type ColourPlace =
  | { kind: "host"; connectionId: string }
  | { kind: "room"; connectionId: string; roomId: string }
  | { kind: "tab"; connectionId: string; tabId: string };

const unseen = (noun: Noun, field: Field, inline: boolean) => {
  const detail = `World has not seen that ${noun}; look again.`;
  if (!inline)
    store.notify({ kind: "error", message: title(noun, field, ""), detail });
  return Promise.resolve(detail);
};

/**
 * Choose a host's, room's or tab's colour through World, or clear it with
 * null (world-agent-identity 8.2). `expected` is the place's own colour as
 * World published it; every view shows the result from the publication.
 */
export function colourThroughWorld(
  place: ColourPlace,
  colour: string | null,
  inline = false,
): Promise<string | null> {
  const connection = shown(place.connectionId);
  const snapshot = connection?.snapshot;
  if (!connection || !snapshot) return unseen(place.kind, "colour", inline);
  const rooms = new Set(snapshot.workspaces.map((room) => room.workspace_id));
  const key =
    place.kind === "host"
      ? hostColorKey(place.connectionId)
      : place.kind === "room"
        ? workspaceColorKey(place.connectionId, place.roomId)
        : tabCardKey(place.connectionId, place.tabId, rooms);
  const own = worldRuntimeStore.get().appearance?.colours[key] ?? "";
  const base = {
    connection_id: place.connectionId,
    generation: connection.generation,
  };
  const entity: WorldCommandEntity =
    place.kind === "host"
      ? { kind: "host", ...base }
      : place.kind === "room"
        ? { kind: "room", ...base, room_id: place.roomId }
        : { kind: "tab", ...base, tab_id: place.tabId };
  return commandThroughWorld(entity, "colour", own, colour ?? "", inline);
}

/** The published appearance of a pane World shows on this connection. */
const paneAppearance = (
  connectionId: string,
  match: (pane: { tab_id?: string; agent_id?: string }) => boolean,
) => {
  const pane = shown(connectionId)?.snapshot?.panes.find(match);
  const terminal = pane?.terminal_id;
  return terminal
    ? (worldRuntimeStore.get().appearance?.terminals[
        terminalKey({ connection_id: connectionId, terminal_id: terminal })
      ] ?? null)
    : null;
};

/**
 * Set a tab's status text through World, or clear it with "". The tab's
 * status is the one World publishes on its agents.
 */
export function statusThroughWorld(
  connectionId: string,
  tabId: string,
  status: string,
  inline = false,
): Promise<string | null> {
  const connection = shown(connectionId);
  if (!connection?.snapshot?.tabs.some((tab) => tab.tab_id === tabId))
    return unseen("tab", "status_text", inline);
  const own =
    paneAppearance(connectionId, (pane) => pane.tab_id === tabId)
      ?.status_text ?? "";
  return commandThroughWorld(
    {
      kind: "tab",
      connection_id: connectionId,
      generation: connection.generation,
      tab_id: tabId,
    },
    "status_text",
    own,
    status,
    inline,
  );
}

/** Choose an agent's avatar through World, or clear it with null. */
export function lookThroughWorld(
  connectionId: string,
  agentId: string,
  avatar: string | null,
  inline = false,
): Promise<string | null> {
  const connection = shown(connectionId);
  const appearance = paneAppearance(
    connectionId,
    (pane) => pane.agent_id === agentId,
  );
  if (!connection || !appearance) return unseen("agent", "look", inline);
  return commandThroughWorld(
    {
      kind: "agent",
      connection_id: connectionId,
      generation: connection.generation,
      agent_id: agentId,
    },
    "look",
    appearance.avatar ?? "",
    avatar ?? "",
    inline,
  );
}

/** The agent seated in this terminal, as every view shows it now. */
const seatedAgent = (connectionId: string, terminalId: string) => {
  const connection = shown(connectionId);
  const pane = connection?.snapshot?.panes.find(
    (row) => row.terminal_id === terminalId,
  );
  return connection && pane?.agent_id
    ? {
        entity: {
          kind: "agent" as const,
          connection_id: connectionId,
          generation: connection.generation,
          agent_id: pane.agent_id,
        },
        offer: pane.agent_offer?.agent_id ?? "",
      }
    : null;
};

/**
 * Confirm "Same agent as …?" through World (world-agent-identity 9.1): the
 * earlier agent World offers takes this terminal and this agent ends.
 * World refuses if it no longer offers that agent.
 */
export function sameAgentThroughWorld(
  connectionId: string,
  terminalId: string,
  earlier: string,
): Promise<string | null> {
  const seated = seatedAgent(connectionId, terminalId);
  if (!seated) return unseen("agent", "same_as", false);
  return commandThroughWorld(seated.entity, "same_as", seated.offer, earlier);
}

/**
 * Watch, mute or focus the agent in this terminal through World
 * (world-one-object 8.1), or clear its own choice with null so its groups'
 * intent applies. World refuses if the choice changed since it was shown.
 */
export function interestThroughWorld(
  connectionId: string,
  terminalId: string,
  interest: StoredInterest | null,
): Promise<string | null> {
  const seated = seatedAgent(connectionId, terminalId);
  if (!seated) return unseen("agent", "interest", false);
  const shown =
    worldRuntimeStore.get().interest?.terminals[
      interestKey(connectionId, terminalId)
    ]?.override;
  return commandThroughWorld(
    seated.entity,
    "interest",
    shown ?? "",
    interest ?? "",
  );
}

/** End the agent in this terminal through World: final, its record stays. */
export function endAgentThroughWorld(
  connectionId: string,
  terminalId: string,
): Promise<string | null> {
  const seated = seatedAgent(connectionId, terminalId);
  if (!seated) return unseen("agent", "ended", false);
  return commandThroughWorld(seated.entity, "ended", "false", "true");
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
function installRuntimeGroupingControl() {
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

/**
 * Change "Let devices on my network connect" through World: the setting
 * command names the switch World published and the value asked for; World
 * records it, opens or closes its network listeners and publishes the
 * result, which every browser's switch shows. Resolves with why World did
 * not store it, or null once it did.
 */
async function setNetworkAccessThroughWorld(
  expected: boolean | null,
  value: boolean,
): Promise<string | null> {
  try {
    const reply = (await bridge.call(
      "world.command",
      {
        id: newId(),
        entity: { kind: "setting", key: NETWORK_ACCESS_SETTING_KEY },
        field: "value",
        expected,
        value,
      },
      30_000,
    )) as { state?: unknown; detail?: unknown } | null;
    if (reply?.state === "stored") return null;
    return typeof reply?.detail === "string"
      ? reply.detail
      : "World did not store the setting.";
  } catch (cause) {
    return cause instanceof Error ? cause.message : String(cause);
  }
}

/** Give the network switch World's published value and its command. */
function installNetworkAccessControl() {
  const published = () => worldRuntimeStore.get().networkAccess ?? null;
  provideNetworkAccessControl({
    get: published,
    connected: () => bridge.status === "connected",
    subscribe: (listener) => {
      const off = worldRuntimeStore.subscribe(listener);
      const offStatus = bridge.onStatus(listener);
      return () => {
        void off();
        offStatus();
      };
    },
    set: (value) =>
      setNetworkAccessThroughWorld(published()?.on ?? null, value),
  });
}

/** Give Settings' Vault tab World's published vault status (read only). */
function installVaultStatusControl() {
  provideVaultStatus({
    get: () => worldRuntimeStore.get().vault ?? null,
    subscribe: (listener) => {
      const off = worldRuntimeStore.subscribe(listener);
      return () => void off();
    },
  });
}

/**
 * Give Settings World's published values: "Group runtimes" and the network
 * switch with their commands, and the vault's status (read only).
 */
export function installSettingsControls() {
  installRuntimeGroupingControl();
  installNetworkAccessControl();
  installVaultStatusControl();
}

/**
 * Pin or unpin a tab or room through World (world-one-object 6.1, 6.2):
 * the one pin every view shows. The generation and the pin it is changed
 * from are the ones every view shows now.
 */
export function pinThroughWorld(
  target:
    | { kind: "tab"; connectionId: string; tabId: string }
    | { kind: "room"; connectionId: string; roomId: string },
  pinned: boolean,
) {
  const connection = shown(target.connectionId);
  const snapshot = connection?.snapshot;
  const seen =
    target.kind === "tab"
      ? snapshot?.tabs.some((tab) => tab.tab_id === target.tabId)
      : snapshot?.workspaces.some(
          (room) => room.workspace_id === target.roomId,
        );
  const value = String(pinned);
  if (!connection || !seen) {
    const detail = `World has not seen that ${target.kind}; look again.`;
    store.notify({
      kind: "error",
      message: title(target.kind, "pinned", value),
      detail,
    });
    return Promise.resolve(detail);
  }
  const entity: WorldCommandEntity =
    target.kind === "tab"
      ? {
          kind: "tab",
          connection_id: target.connectionId,
          generation: connection.generation,
          tab_id: target.tabId,
        }
      : {
          kind: "room",
          connection_id: target.connectionId,
          generation: connection.generation,
          room_id: target.roomId,
        };
  const shownPinned =
    target.kind === "tab"
      ? worldTabPinned(target.connectionId, target.tabId)
      : worldRoomPinned(target.connectionId, target.roomId);
  return commandThroughWorld(entity, "pinned", String(shownPinned), value);
}

/** A desk (its tab) or an agent pane World moves (world-one-object 9.1). */
export type PlacedEntity = Extract<
  WorldCommandEntity,
  { kind: "tab" | "pane" }
>;

/**
 * Where a desk (its room) or an agent pane (its tab) is shown: a move in
 * progress, else where the view showed it, else the published topology of
 * its connection and generation.
 */
function placeShown(entity: PlacedEntity, shown: string | undefined) {
  const pending = worldRuntimeStore.pendingValue(entity, "placement");
  if (pending !== undefined) return pending;
  if (shown) return shown;
  const snapshot = worldRuntimeStore
    .get()
    .connections.find(
      (connection) =>
        connection.connectionId === entity.connection_id &&
        connection.generation === entity.generation,
    )?.snapshot;
  return entity.kind === "tab"
    ? snapshot?.tabs.find((tab) => tab.tab_id === entity.tab_id)?.workspace_id
    : snapshot?.panes.find((pane) => pane.pane_id === entity.pane_id)?.tab_id;
}

/**
 * A move as World published its end, or why there is none: `replied` when
 * World took the command and then restarted before it saw the result.
 */
export type PlacementOutcome =
  | { command: WorldCommand }
  | { command: null; replied: boolean; detail: string };

/**
 * Send a command that takes several steps and follow it to its end as World
 * publishes it: every view, this one included, follows the published
 * command until it settles, not the reply.
 */
async function followThroughWorld(
  command: WorldCommand,
  options: Record<string, unknown>,
  /** Why there is no end when World restarted before it saw one. */
  lost = "World restarted before it saw the result; look again.",
): Promise<PlacementOutcome> {
  const { promise: published, resolve } =
    Promise.withResolvers<WorldCommand | null>();
  const held = worldRuntimeStore.holdPending(command, resolve);
  let replied = false;
  let detail = lost;
  try {
    const { id, entity, field, expected, value } = command;
    const reply = await bridge.call(
      "world.command",
      { id, entity, field, expected, value, options },
      90_000,
    );
    replied = true;
    const [answer] = parseWorldCommands([reply]);
    if (answer && !inProgress(answer)) {
      held.release();
      return { command: answer };
    }
  } catch (cause) {
    // Refused before World recorded it, or the reply was lost: the
    // publication tells which.
    detail = cause instanceof Error ? cause.message : String(cause);
  }
  held.answered();
  const outcome = await published;
  return outcome ? { command: outcome } : { command: null, replied, detail };
}

/**
 * Move a desk to a room, or an agent pane to a desk, through World. World
 * records the move before its first step and publishes its state.
 * `value` is the room's or desk's ID on the same connection and generation;
 * World compares `shown` with where it is.
 */
export async function placeThroughWorld(
  entity: PlacedEntity,
  value: string,
  options: { allow_close_room?: boolean; inherited_color?: boolean } = {},
  /** The room or desk the view shows it in; World refuses if it moved since. */
  shown?: string,
): Promise<PlacementOutcome> {
  const noun = entity.kind === "tab" ? "desk" : "agent";
  const expected = placeShown(entity, shown);
  if (expected === undefined)
    return {
      command: null,
      replied: false,
      detail: `World does not show that ${noun} now; look again.`,
    };
  return followThroughWorld(
    {
      id: newId(),
      entity,
      field: "placement",
      expected,
      value,
      state: "accepted",
    },
    options,
    "World restarted before it saw where it went; look again.",
  );
}

/** A host (its rooms) or a room (its desks) World orders (world-one-object 9.2). */
export type OrderedEntity = Extract<
  WorldCommandEntity,
  { kind: "host" | "room" }
>;

/**
 * A host's room order or a room's desk order as World shows it: an order
 * still in progress, else the published one of its connection and
 * generation. Undefined when World does not show it.
 *
 * @internal
 */
export function orderShown(entity: OrderedEntity): string[] | undefined {
  const pending = worldRuntimeStore.pendingValue(entity, "order");
  if (pending !== undefined) return decodeOrder(pending);
  const snapshot = worldRuntimeStore
    .get()
    .connections.find(
      (connection) =>
        connection.connectionId === entity.connection_id &&
        connection.generation === entity.generation,
    )?.snapshot;
  if (!snapshot) return undefined;
  if (entity.kind === "host") return roomOrder(snapshot.workspaces);
  if (!snapshot.workspaces.some((room) => room.workspace_id === entity.room_id))
    return undefined;
  return tabOrder(snapshot.tabs, entity.room_id);
}

export type OrderOutcome =
  { status: "moved" } | { status: "refused"; reason: string; message: string };

/**
 * Change a host's room order or a room's desk order through World.
 * `reorder` turns the order World shows into the one asked for (undefined
 * when it cannot); World refuses if the order changed since, moves what has
 * to move on the entity's own connection and generation, and resolves when
 * it saw the new order or why not. `spots_follow` moves the rooms' Town
 * spots with them (Board's room steps).
 */
export async function orderThroughWorld(
  entity: OrderedEntity,
  reorder: (order: readonly string[]) => readonly string[] | undefined,
  options: { spots_follow?: boolean } = {},
): Promise<OrderOutcome> {
  const noun = entity.kind === "host" ? "host's rooms" : "room's desks";
  const shown = orderShown(entity);
  const target = shown && reorder(shown);
  if (!shown || !target)
    return {
      status: "refused",
      reason: "changed",
      message: `World does not show the ${noun} in that order now; look again.`,
    };
  const expected = encodeOrder(shown);
  const value = encodeOrder(target);
  if (value === expected) return { status: "moved" };
  const outcome = await followThroughWorld(
    { id: newId(), entity, field: "order", expected, value, state: "accepted" },
    options.spots_follow && entity.kind === "host"
      ? { spots_follow: true }
      : {},
  );
  const { command } = outcome;
  if (!command)
    return { status: "refused", reason: "world", message: outcome.detail };
  if (
    (command.state === "observed" || command.state === "stored") &&
    command.observed === command.value
  )
    return { status: "moved" };
  return {
    status: "refused",
    reason: command.state === "refused" ? "world" : command.state,
    message:
      command.detail ??
      `World could not tell whether the ${noun} were reordered.`,
  };
}
