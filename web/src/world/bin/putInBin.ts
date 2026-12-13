import type { BinStop, BinView } from "../../../../shared/bin";
import { store } from "../../store";
import {
  coreKillConfirmation,
  coreKillPlan,
  type CoreKillPlan,
} from "../coreControl";
import { confirmCoreKill } from "../CoreKillConfirm";
import type { WorldLeafObject, WorldObjectNode } from "../worldObject";
import { chatOpenHere, confirmBin } from "./binConfirm";
import { binAddRequest, binEntryOf } from "./binStore";
import { worldBinStore } from "./useWorldBin";

/**
 * The one rule for what may go in the bin, in every view and menu: a live
 * agent World controls, a Herdr one (actionable) or a herdr-core one
 * (coreControl, closed after its children are confirmed).
 */
export function binnableAgent(
  node: WorldObjectNode | null | undefined,
): node is WorldLeafObject {
  return (
    node?.kind === "agent" &&
    !node.stale &&
    (node.actionable || node.coreControl === true)
  );
}

/**
 * Put an agent in the bin: it is held, and Town's next bus takes it. World
 * keeps a tab it publishes pinned from losing its last pane. Dropped on a
 * Town bus stop (`stop`), it waits there. The Town master and an agent
 * whose chat is open go in only once confirmed; each held one is
 * announced with Take out (owner try 6, item 16). True once held.
 */
export async function putInBin(
  leaf: WorldLeafObject,
  view: BinView,
  stop?: BinStop | null,
) {
  if (!(await confirmBin([leaf]))) return false;
  return held(leaf, view, stop);
}

/** Several agents at once (Board's selection, Town's desk): one confirm for those that need it. */
export async function putAllInBin(
  leaves: readonly WorldLeafObject[],
  view: BinView,
  stop?: BinStop | null,
) {
  if (!leaves.length || !(await confirmBin(leaves))) return false;
  // One after another: a herdr-core agent's own confirm waits its turn.
  let all = true;
  for (const leaf of leaves) all = (await held(leaf, view, stop)) && all;
  return all;
}

async function held(
  leaf: WorldLeafObject,
  view: BinView,
  stop?: BinStop | null,
) {
  const request = binAddRequest(leaf, view, stop);
  let error: string | null;
  if (leaf.coreControl) {
    // A herdr-core agent: the bus's close is a native kill, which ends its
    // children too. They are named first; nothing beyond them ends.
    const confirmation = await confirmCoreBin(leaf);
    if (!confirmation) return false;
    error = await worldBinStore().add({
      ...request,
      runtime: "herdr-core",
      confirmation,
    });
  } else error = await worldBinStore().add(request);
  if (error)
    store.notify({
      kind: "error",
      message: `${leaf.label} was not put in the bin`,
      detail: error,
    });
  else announce(leaf);
  return !error;
}

/**
 * The toast that says where it went, with one press to take it out; none
 * when its window is open here, whose own banner says so, so the notice
 * never shows twice, one half hidden (port-72, X35).
 */
function announce(leaf: WorldLeafObject) {
  if (chatOpenHere(leaf)) return;
  const entry = binEntryOf(worldBinStore().get(), {
    connectionId: leaf.connectionId,
    generation: leaf.generation,
    terminalId: leaf.terminalId,
  })?.entry;
  if (!entry) return;
  store.notify({
    kind: "info",
    message: `${leaf.label} is in the bin`,
    actionLabel: "Take out",
    actionBinEntryId: entry.id,
    autoDismissMs: BIN_TOAST_MS,
  });
}

/** The toast stays this long; Needs you keeps the row while it waits. */
const BIN_TOAST_MS = 20_000;

/** What ends with a core agent, confirmed when there is more than it. */
async function confirmCoreBin(leaf: WorldLeafObject) {
  let plan: CoreKillPlan;
  try {
    plan = await coreKillPlan(
      { connectionId: leaf.connectionId, generation: leaf.generation },
      { terminals: [leaf.terminalId] },
    );
  } catch (cause) {
    store.notify({
      kind: "error",
      message: `${leaf.label} was not put in the bin`,
      detail: cause instanceof Error ? cause.message : String(cause),
    });
    return null;
  }
  if (!plan.roots.length) {
    store.notify({
      kind: "error",
      message: `${leaf.label} was not put in the bin`,
      detail: "It has already ended.",
    });
    return null;
  }
  if (
    plan.descendants.length &&
    !(await confirmCoreKill({
      title: "Put in the bin",
      message: `When the bus takes ${leaf.label}, it ends.`,
      confirmLabel: "Put in the bin",
      plan,
    }))
  )
    return null;
  return coreKillConfirmation(plan);
}

/** Take a held agent out of the bin, saying so if World could not. */
export async function takeOutOfBin(id: string) {
  const failed = await worldBinStore().restore(id);
  if (failed)
    store.notify({
      kind: "error",
      message: "It was not taken out of the bin",
      detail: failed,
    });
  return !failed;
}
