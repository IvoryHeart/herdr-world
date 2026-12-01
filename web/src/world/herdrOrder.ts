/**
 * Room and desk order verbs shared by Town, Board and Spaces (openspec
 * world-one-object 9.2). Each turns the order World publishes into the one
 * asked for and sends it as an `order` World command on the exact
 * connection and runtime generation that owns the rooms or desks
 * (`orderThroughWorld`); the service reads Herdr's order again, moves what
 * has to move there and settles on the read that shows it. No view lists
 * Herdr's order or keeps one of its own: every view moves when World
 * publishes the new order.
 *
 * The Town scale scene's hosts are page-local (`?scene=town-scale`), unknown
 * to the service: their order changes in the scene itself.
 */

import {
  orderInsert,
  orderMoves,
  orderOnto,
  orderStep,
  orderWith,
  roomOrder,
  tabOrder,
} from "../../../shared/worldOrder";
import { store } from "../store";
import { worldRuntimeStore } from "./runtimeStore";
import { townScaleRuntime } from "./town/townScaleRuntime";
import {
  orderThroughWorld,
  type OrderedEntity,
  type OrderOutcome,
} from "./worldCommands";
import type { Tab, Workspace } from "../types";

export { orderNeighbor as herdrOrderNeighbor } from "../../../shared/worldOrder";

/** The connection and runtime generation that own what moves. */
export type HerdrOrderOwner = { connectionId: string; generation: number };

export type HerdrOrderOutcome = OrderOutcome;

const hostOf = (owner: HerdrOrderOwner): OrderedEntity => ({
  kind: "host",
  connection_id: owner.connectionId,
  generation: owner.generation,
});

const roomOf = (owner: HerdrOrderOwner, roomId: string): OrderedEntity => ({
  kind: "room",
  connection_id: owner.connectionId,
  generation: owner.generation,
  room_id: roomId,
});

const edge = (step: -1 | 1): HerdrOrderOutcome => ({
  status: "refused",
  reason: "edge",
  message: `It is already ${step < 0 ? "first" : "last"} in Herdr.`,
});

/** The Town scale scene's own host, when the page shows the scene. */
function sceneOf(owner: HerdrOrderOwner) {
  const runtime = townScaleRuntime();
  const client = runtime?.client(owner.connectionId);
  return runtime && client
    ? { runtime, client, connectionId: owner.connectionId }
    : null;
}

/**
 * Change the order of a scene host's rooms, or of the room's desks that
 * holds `tabId`, in the scene.
 */
async function sceneOrder(
  scene: NonNullable<ReturnType<typeof sceneOf>>,
  tabId: string | null,
  reorder: (order: readonly string[]) => readonly string[] | undefined,
): Promise<HerdrOrderOutcome> {
  const tabs = tabId
    ? ((await scene.client.call("tab.list", {})) as { tabs: Tab[] }).tabs
    : [];
  const roomId = tabs.find((tab) => tab.tab_id === tabId)?.workspace_id;
  const order = tabId
    ? tabOrder(tabs, roomId ?? "")
    : roomOrder(
        (
          (await scene.client.call("workspace.list", {})) as {
            workspaces: Workspace[];
          }
        ).workspaces,
      );
  const target = reorder(order);
  const moves = target && orderMoves(order, target);
  if (!moves)
    return { status: "refused", reason: "changed", message: "Try again." };
  for (const move of moves)
    if (roomId)
      scene.runtime.moveTab(scene.connectionId, move.id, move.insert_index);
    else scene.runtime.moveRoom(scene.connectionId, move.id, move.insert_index);
  return { status: "moved" };
}

/** Order a host's rooms through World (or in the scene). */
function orderRooms(
  owner: HerdrOrderOwner,
  reorder: (order: readonly string[]) => readonly string[] | undefined,
  options: { spots_follow?: boolean } = {},
) {
  const scene = sceneOf(owner);
  return scene
    ? sceneOrder(scene, null, reorder)
    : orderThroughWorld(hostOf(owner), reorder, options);
}

/** The room World publishes the desk in. */
const publishedRoomOf = (owner: HerdrOrderOwner, tabId: string) =>
  worldRuntimeStore
    .get()
    .connections.find(
      (connection) =>
        connection.connectionId === owner.connectionId &&
        connection.generation === owner.generation,
    )
    ?.snapshot?.tabs.find((tab) => tab.tab_id === tabId)?.workspace_id;

/** Order the desks of the room that holds `tabId` through World (or in the scene). */
async function orderTabs(
  owner: HerdrOrderOwner,
  tabId: string,
  reorder: (order: readonly string[]) => readonly string[] | undefined,
): Promise<HerdrOrderOutcome> {
  const scene = sceneOf(owner);
  if (scene) return sceneOrder(scene, tabId, reorder);
  const roomId = publishedRoomOf(owner, tabId);
  if (!roomId)
    return {
      status: "refused",
      reason: "changed",
      message: "World does not show that desk now; look again.",
    };
  return orderThroughWorld(roomOf(owner, roomId), reorder);
}

/**
 * Put a host's rooms `ids` in that order, leaving its other rooms where
 * they are.
 */
export function requestWorkspaceOrder(
  owner: HerdrOrderOwner,
  ids: readonly string[],
): Promise<HerdrOrderOutcome> {
  if (!ids.length) return Promise.resolve({ status: "moved" });
  return orderRooms(owner, (order) => orderWith(order, ids));
}

/**
 * Move a room to before the room at `insertIndex` (the end appends).
 *
 * @internal
 */
export function requestWorkspaceInsert(
  owner: HerdrOrderOwner,
  workspaceId: string,
  insertIndex: number,
): Promise<HerdrOrderOutcome> {
  return orderRooms(owner, (order) =>
    orderInsert(order, workspaceId, insertIndex),
  );
}

/**
 * Move one room a place earlier or later: it changes places with its
 * neighbour, and so do their Town spots (Board's room steps).
 */
export async function requestWorkspaceStep(
  owner: HerdrOrderOwner,
  workspaceId: string,
  step: -1 | 1,
): Promise<HerdrOrderOutcome> {
  let atEdge = false;
  const outcome = await orderRooms(
    owner,
    (order) => {
      const next = orderStep(order, workspaceId, step);
      if (next === null) atEdge = true;
      return next ?? undefined;
    },
    { spots_follow: true },
  );
  return atEdge ? edge(step) : outcome;
}

/**
 * Reorder a desk within its room: it takes `ontoId`'s slot (as a tab
 * dragged onto another in Spaces), or goes last when `ontoId` is null.
 */
export function requestTabReorder(
  owner: HerdrOrderOwner,
  tabId: string,
  ontoId: string | null,
): Promise<HerdrOrderOutcome> {
  return orderTabs(owner, tabId, (order) => orderOnto(order, tabId, ontoId));
}

/**
 * Move a desk to before the desk at `insertIndex` (the end appends).
 *
 * @internal
 */
export function requestTabInsert(
  owner: HerdrOrderOwner,
  tabId: string,
  insertIndex: number,
): Promise<HerdrOrderOutcome> {
  return orderTabs(owner, tabId, (order) =>
    orderInsert(order, tabId, insertIndex),
  );
}

/** Move a desk one place earlier or later in its room. */
export async function requestTabStep(
  owner: HerdrOrderOwner,
  tabId: string,
  step: -1 | 1,
): Promise<HerdrOrderOutcome> {
  let atEdge = false;
  const outcome = await orderTabs(owner, tabId, (order) => {
    const next = orderStep(order, tabId, step);
    if (next === null) atEdge = true;
    return next ?? undefined;
  });
  return atEdge ? edge(step) : outcome;
}

/** A connection as World publishes it now: its runtime generation. */
function publishedOwner(connectionId: string): HerdrOrderOwner | undefined {
  const connection = worldRuntimeStore
    .get()
    .connections.find((each) => each.connectionId === connectionId);
  return connection
    ? { connectionId, generation: connection.generation }
    : undefined;
}

/** Report an order Spaces asked for that did not happen. */
async function reported(
  what: string,
  order: Promise<HerdrOrderOutcome> | undefined,
) {
  const outcome = (await order) ?? {
    status: "refused",
    message: "World has not seen that host; look again.",
  };
  if (outcome.status !== "moved")
    store.notify({
      kind: "error",
      message: `${what} was not moved`,
      detail: outcome.message,
    });
  return outcome;
}

/**
 * Spaces' tab drag: the tab goes before the tab at `insertIndex` of its
 * room's order through World; a refusal is a notice.
 */
export function reorderSpacesTab(
  connectionId: string,
  tabId: string,
  insertIndex: number,
) {
  const owner = publishedOwner(connectionId);
  return reported("Tab", owner && requestTabInsert(owner, tabId, insertIndex));
}

/**
 * Spaces' room drag: the room goes before the room at `insertIndex` of its
 * host's order through World; a refusal is a notice.
 */
export function reorderSpacesRoom(
  connectionId: string,
  workspaceId: string,
  insertIndex: number,
) {
  const owner = publishedOwner(connectionId);
  return reported(
    "Room",
    owner && requestWorkspaceInsert(owner, workspaceId, insertIndex),
  );
}
