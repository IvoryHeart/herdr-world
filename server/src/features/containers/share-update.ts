/**
 * `world.containers.push_preview`, `push`, `pull_preview` and `pull`
 * (openspec share-world, task 2.4a): after the first copy, the person moves
 * a newer version of one shared item into one of World's own running share
 * containers, or out of it into this computer, always after seeing the
 * change. The update itself is `share/share-update.ts`. Each applied item's
 * outcome (done, unchanged, refused or failed) is one `share.push` or
 * `share.pull` change in World's history (`ledger_changes`), naming the
 * item, the container and the commits or sizes, never a secret. Previews
 * change nothing and are not recorded.
 */
import type { ContainerEngineId } from "../../../../shared/containerEngine";
import {
  type ContainerPlacement,
  PlacementError,
} from "../../containers/placement";
import type { CopyInPorts } from "../../share/copy-in";
import {
  applyPull,
  applyPush,
  previewPull,
  previewPush,
} from "../../share/share-update";
import {
  parsePullItem,
  parsePullRequest,
  parsePushItem,
  parsePushRequest,
  type PullItem,
  type PushItem,
  type UpdateChange,
  type UpdateResult,
} from "../../share/share-update-items";
import type { LedgerStore } from "../../world/world-ledger";
import { chosenId, findRunningShare, recordLedgerChange } from "./copy-in";

/** The history commands an applied update records. */
type UpdateCommand = "share.push" | "share.pull";

/** Where applied push and pull outcomes are recorded. */
export type ShareUpdateHistory = {
  record(command: UpdateCommand, summary: string): Promise<void>;
};

/** World's history in `ledger_changes`, one change per applied item. */
export function ledgerShareUpdateHistory(
  ledger: () => LedgerStore,
  now: () => number,
): ShareUpdateHistory {
  return {
    record: (command, summary) =>
      recordLedgerChange(ledger(), now(), command, summary),
  };
}

const short = (commit: string | null) => commit?.slice(0, 12) ?? "nothing";

/** What changed, in words: commits for a branch, sizes for a file. */
function changeWords(change: UpdateChange | undefined): string {
  if (!change) return "";
  if (change.kind === "repository")
    return ` (${short(change.from)} to ${short(change.to)}, ${change.commits} commit${change.commits === 1 ? "" : "s"})`;
  const before =
    change.size_before === null ? "new" : `${change.size_before} bytes`;
  return ` (${before} to ${change.size_after} bytes)`;
}

/** @internal One history line for one applied push; reasons never hold a secret. */
export function pushSummary(
  result: UpdateResult<PushItem>,
  container: string,
): string {
  const { item } = result;
  const what =
    item.kind === "repository"
      ? `repository ${item.path} (branch ${item.branch})`
      : `file ${item.path}`;
  if (result.status === "done")
    return `Pushed ${what} into ${container} at ${result.destination}${changeWords(result.change)}`;
  if (result.status === "unchanged")
    return `Pushed nothing for ${what} into ${container}: it was already the same`;
  const verb = result.status === "refused" ? "Refused" : "Failed";
  return `${verb} to push ${what} into ${container}: ${result.reason}`;
}

/** @internal One history line for one applied pull; reasons never hold a secret. */
export function pullSummary(
  result: UpdateResult<PullItem>,
  container: string,
): string {
  const { item } = result;
  const what =
    item.kind === "repository"
      ? `branch ${item.branch} of ${item.folder} from ${container} into ${item.path}`
      : `file ${item.name} from ${container} into ${item.folder}`;
  const left = result.note ? `. ${result.note}` : "";
  if (result.status === "done")
    return `Pulled ${what} as ${result.destination}${changeWords(result.change)}${left}`;
  if (result.status === "unchanged")
    return `Pulled nothing for ${what}: it was already the same${left}`;
  const verb = result.status === "refused" ? "Refused" : "Failed";
  return `${verb} to pull ${what}: ${result.reason}`;
}

type Deps = {
  engine: ContainerEngineId;
  placement: ContainerPlacement;
  ports: CopyInPorts;
  history?: ShareUpdateHistory;
};

type Params = Readonly<Record<string, unknown>>;

const ITEM_WORDS = {
  push: "Name what to push: a repository with a branch, or a file.",
  pull: "Name what to pull: a shared repository's branch with a local repository, or a shared file with a local folder.",
} as const;

/** The running share container a call names, as a copy target. */
async function targetOf(params: Params, deps: Deps, before: string) {
  const name = params.name;
  if (typeof name !== "string") throw new PlacementError("Name the container.");
  const { shareId, id } = await findRunningShare(
    deps.placement,
    name,
    before,
    chosenId(params),
  );
  return { name, target: { engine: deps.engine, shareId, containerId: id } };
}

/** Record an applied outcome; the update happened whether or not history takes it. */
async function recorded(
  deps: Deps,
  command: UpdateCommand,
  summary: string,
): Promise<boolean> {
  if (!deps.history) return true;
  return deps.history.record(command, summary).then(
    () => true,
    () => false,
  );
}

/** Handle one of the four update verbs on the given engine's placement. */
export async function handleShareUpdate(
  method: string,
  params: Params,
  deps: Deps,
): Promise<unknown> {
  if (method === "world.containers.push_preview") {
    const item = parsePushItem(params.item);
    if (!item) throw new PlacementError(ITEM_WORDS.push);
    const { name, target } = await targetOf(params, deps, "pushing into it");
    return {
      container: name,
      preview: await previewPush(item, target, deps.ports),
    };
  }
  if (method === "world.containers.push") {
    const request = parsePushRequest(params.item, params.expected);
    if (!request)
      throw new PlacementError(`${ITEM_WORDS.push} Preview it first.`);
    const { name, target } = await targetOf(params, deps, "pushing into it");
    const result = await applyPush(request, target, deps.ports);
    const ok = await recorded(deps, "share.push", pushSummary(result, name));
    return { container: name, result, history_recorded: ok };
  }
  if (method === "world.containers.pull_preview") {
    const item = parsePullItem(params.item);
    if (!item) throw new PlacementError(ITEM_WORDS.pull);
    const { name, target } = await targetOf(params, deps, "pulling from it");
    return {
      container: name,
      preview: await previewPull(item, target, deps.ports),
    };
  }
  if (method === "world.containers.pull") {
    const request = parsePullRequest(params.item, params.expected);
    if (!request)
      throw new PlacementError(`${ITEM_WORDS.pull} Preview it first.`);
    const { name, target } = await targetOf(params, deps, "pulling from it");
    const result = await applyPull(request, target, deps.ports);
    const ok = await recorded(deps, "share.pull", pullSummary(result, name));
    return { container: name, result, history_recorded: ok };
  }
  throw new PlacementError(`World has no containers verb ${method}.`);
}

/** The verbs this handler answers. */
export const SHARE_UPDATE_METHODS: ReadonlySet<string> = new Set([
  "world.containers.push_preview",
  "world.containers.push",
  "world.containers.pull_preview",
  "world.containers.pull",
]);
