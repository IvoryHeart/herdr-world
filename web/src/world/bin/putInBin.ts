import type { BinStop, BinView } from "../../../../shared/bin";
import { store } from "../../store";
import {
  coreKillConfirmation,
  coreKillPlan,
  type CoreKillPlan,
} from "../coreControl";
import { confirmCoreKill } from "../CoreKillConfirm";
import type { WorldLeafObject, WorldObjectNode } from "../worldObject";
import { binAddRequest } from "./binStore";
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
 * Town bus stop (`stop`), it waits there. True once held.
 */
export async function putInBin(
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
  return !error;
}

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
