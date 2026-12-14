/**
 * `world.containers.copy_in` (openspec share-world, task 2.4): the person
 * copies chosen repository branches and files into one of World's own share
 * containers. The container must be in the engine's list of World's labelled
 * containers and running; the copy itself is `share/copy-in.ts`. Each item's
 * outcome is a `share.copy_in` entry in World's history (`ledger_changes`),
 * naming the item and the container, never a secret.
 */
import type { ContainerEngineId } from "../../../../shared/containerEngine";
import {
  type ContainerPlacement,
  PlacementError,
  requireSameContainer,
} from "../../containers/placement";
import {
  isShareId,
  shareContainerName,
} from "../../containers/share-container";
import { copyIn, type CopyInPorts } from "../../share/copy-in";
import { type CopyInResult, parseCopyInItems } from "../../share/copy-in-items";
import type { LedgerStore } from "../../world/world-ledger";

/** Where copy-in outcomes are recorded. */
export type CopyInHistory = {
  record(summary: string): Promise<void>;
};

/**
 * Record one change in World's history (`ledger_changes`) under `command`,
 * timed by World's clock and made by World itself.
 */
export async function recordLedgerChange(
  store: LedgerStore,
  at: number,
  command: string,
  summary: string,
): Promise<void> {
  const id = await store.nextId("c");
  await store.update((document) => {
    document.changes.push({
      id,
      at,
      actor: { label: "World", verified: false },
      command,
      summary,
      undo: null,
    });
  });
}

/** World's history in `ledger_changes`, one change per item, timed by World's clock. */
export function ledgerCopyInHistory(
  ledger: () => LedgerStore,
  now: () => number,
): CopyInHistory {
  return {
    record: (summary) =>
      recordLedgerChange(ledger(), now(), "share.copy_in", summary),
  };
}

/**
 * The share container named `name`, when the engine lists it with World's
 * share label, its name is the one that label's share id derives, and it is
 * running; refused otherwise. `before` finishes "Start
 * <name> before …". `id` is the engine id the person saw; a container
 * re-made under the name since is refused, and the copy is made on that id.
 */
export async function findRunningShare(
  placement: ContainerPlacement,
  name: string,
  before: string,
  id?: string,
): Promise<{ shareId: string; id: string }> {
  const container = (await placement.list()).find(
    (entry) => entry.name === name,
  );
  // The name must be the one World derives from the label's share id: a
  // container named one way and labelled another is not World's, and every
  // later command would reach the label's container instead.
  if (
    !container ||
    !isShareId(container.shareId) ||
    shareContainerName(container.shareId) !== name
  )
    throw new PlacementError(
      "That container isn't one of World's shared containers.",
    );
  requireSameContainer(container, id);
  if (container.state !== "running")
    throw new PlacementError(`Start ${name} before ${before}.`);
  return { shareId: container.shareId, id: container.id };
}

/** @internal One history line for one item's outcome; reasons never hold a secret. */
export function copyInSummary(result: CopyInResult, container: string): string {
  const { item } = result;
  const what =
    item.kind === "repository"
      ? `repository ${item.path} (branch ${item.branch})`
      : `file ${item.path}`;
  if (result.status === "copied")
    return `Copied ${what} into ${container} at ${result.destination}`;
  const verb = result.status === "refused" ? "Refused" : "Failed";
  return `${verb} to copy ${what} into ${container}: ${result.reason}`;
}

/** The engine id of the container the person chose, when the call names it. */
export function chosenId(params: Readonly<Record<string, unknown>>) {
  return typeof params.id === "string" ? params.id : undefined;
}

/** Handle one copy-in call on the given engine's placement. */
export async function handleCopyIn(
  params: Readonly<Record<string, unknown>>,
  deps: {
    engine: ContainerEngineId;
    placement: ContainerPlacement;
    ports: CopyInPorts;
    history?: CopyInHistory;
  },
) {
  const name = params.name;
  if (typeof name !== "string") throw new PlacementError("Name the container.");
  const items = parseCopyInItems(params.items);
  if (!items)
    throw new PlacementError(
      "List what to copy: repositories with a branch, or files.",
    );
  const container = await findRunningShare(
    deps.placement,
    name,
    "copying into it",
    chosenId(params),
  );
  const results = await copyIn(
    items,
    {
      engine: deps.engine,
      shareId: container.shareId,
      containerId: container.id,
    },
    deps.ports,
  );
  // The copies happened whether or not history takes them; say so rather
  // than turning copied items into an error.
  let recorded = true;
  for (const result of results)
    await deps.history?.record(copyInSummary(result, name)).catch(() => {
      recorded = false;
    });
  return { container: name, results, history_recorded: recorded };
}
