import { binEmptiesTab } from "../../../shared/bin";
import type { BinAdd } from "./bin";
import { coreKillRefusal } from "../herdr-core/kill-plan";
import {
  parseCoreKillConfirmation,
  planCoreKill,
} from "../herdr-core/operations";

/** Admit on the exact runtime before reversible holding; also used by world.command. */
export async function addToBin(
  bin: import("../service/bin-service").BinService,
  input: BinAdd,
) {
  const { registry } = bin;
  const target = { ...input, preserve_tab: false };
  // World's one pin decides whether the tab keeps its last pane, never
  // the view's (openspec world-one-object, task 6.1); read once the host
  // and pane are admitted.
  const keep = () => {
    const pinned = bin.tabPinned(
      String(target.connection_id),
      String(target.tab_id),
    );
    if (pinned === undefined)
      throw new Error("World has not seen that agent's tab; look again");
    target.preserve_tab = pinned;
  };
  if (target.runtime === "herdr-core") {
    // A core terminal: its close is a native kill, admitted only when the
    // confirmation names everything that would end with it right now.
    const lease = bin.coreLease(String(target.connection_id));
    if (
      !lease ||
      lease.generation !== target.connection_generation ||
      !lease.isCurrent()
    )
      throw new Error("That agent's host is unavailable");
    if (target.pane_id !== target.terminal_id)
      throw new Error("invalid bin target");
    const plan = await planCoreKill(lease, [String(target.terminal_id)]);
    if (!plan.roots.length) throw new Error("That agent has already ended");
    const refusal = coreKillRefusal(
      {
        coreId: plan.core_id,
        roots: plan.roots,
        descendants: plan.descendants,
      },
      parseCoreKillConfirmation(target.confirmation),
    );
    if (refusal) {
      throw new Error(refusal);
    }
    keep();
    return registry.add(target);
  }
  // Admission: the pane must still be this terminal on its current runtime.
  const lease = bin.lease(target.connection_id);
  if (
    !lease ||
    lease.generation !== target.connection_generation ||
    !lease.isCurrent()
  )
    throw new Error("That agent's host is unavailable");
  const result = (await lease.call(
    "pane.list",
    { workspace_id: target.workspace_id },
    5_000,
  )) as { panes?: Record<string, unknown>[] } | null;
  const pane = Array.isArray(result?.panes)
    ? result.panes.find((item) => item?.pane_id === target.pane_id)
    : undefined;
  if (
    !lease.isCurrent() ||
    !pane ||
    pane.terminal_id !== target.terminal_id ||
    pane.tab_id !== target.tab_id ||
    pane.workspace_id !== target.workspace_id
  )
    throw new Error("That agent has already closed or moved");
  keep();
  // A pinned tab keeps its last pane: refuse now rather than at the bus.
  if (
    target.preserve_tab === true &&
    binEmptiesTab(
      target,
      result!.panes!.filter(
        (item) =>
          item?.workspace_id === target.workspace_id &&
          item?.tab_id === target.tab_id &&
          typeof item?.pane_id === "string",
      ) as { pane_id: string }[],
      registry.holds(target),
    )
  )
    throw new Error("A pinned tab keeps its last agent; unpin its desk first");
  return registry.add(target);
}
