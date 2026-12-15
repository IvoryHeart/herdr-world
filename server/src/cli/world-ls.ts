import { type HostShare, shareMarkText } from "../../../shared/hostShare";
import {
  omittedLine,
  retainedLine,
  shareContainerLine,
  type WorldShareContainers,
} from "../../../shared/shareContainers";
import type { ShareDriversAt } from "../../../shared/shareDrivers";
import {
  olderRevokedLine,
  type PublishedShare,
  publishedShareLine,
} from "../../../shared/shareGrants";
import {
  type ShareTaskRow,
  shareTaskLine,
  shareTasksNotice,
} from "../../../shared/shareTaskRows";
import type { ShareTasksAt } from "../../../shared/shareTasks";

type LsRuntime = {
  connection_id: string;
  kind: string;
  version: string | null;
  state: string;
  workspaces?: LsRoom[];
};
type LsRoom = {
  /** The room's one name, as World publishes it (shared/worldFacts.ts). */
  name?: string;
  label?: string;
  workspace_id: string;
  tabs?: {
    tab_id: string;
    name?: string;
    panes?: { name?: string; agent?: string }[];
  }[];
};
export type LsResult = {
  grouping?: string;
  /** Town buildings under the setting; hosts are machines either way. */
  buildings?: number;
  groups?: {
    label: string;
    /** Present only for a shared container's host. */
    share?: HostShare;
    /** A shared container's tasks, as World published them. */
    share_tasks?: Omit<
      ShareTasksAt,
      "connection_id" | "generation" | "tasks"
    > & {
      tasks: ShareTaskRow[];
    };
    /** Who drives its terminals, each as one line World worded. */
    share_drivers?: Pick<ShareDriversAt, "state" | "reason"> & {
      terminals: { line: string }[];
    };
    runtimes: {
      connection_id: string;
      runtime: string;
      label: string;
      workspaces?: LsRoom[];
    }[];
  }[];
  /** Each share with another person, as World published it. */
  shares?: PublishedShare[];
  /** How many older revoked shares World keeps outside `shares`. */
  shares_older_revoked?: number;
  /** The shared containers on this computer's engines, as World published them. */
  share_containers?: WorldShareContainers;
  hosts: {
    label: string;
    state: string;
    runtimes: LsRuntime[];
    installable_runtimes: { label: string }[];
  }[];
};

/**
 * `herdr-world ls` for people: the hosts (machines) World publishes, the
 * ones Town, Desk, Board and the Hosts control list, each runtime with its
 * rooms, each room's desks and their agents by World's one name, then any
 * host World holds no runtime on.
 */
export function lsHuman({
  grouping,
  buildings,
  groups,
  shares = [],
  shares_older_revoked = 0,
  share_containers,
  hosts,
}: LsResult) {
  const runtimeLines = (runtime: LsRuntime) => [
    `  ${runtime.kind} ${runtime.version ?? "(version unknown)"} — ${runtime.state}`,
    ...(runtime.workspaces ?? []).flatMap((room) => [
      `    ${room.name ?? room.label ?? room.workspace_id}`,
      ...(room.tabs ?? []).flatMap((desk) => [
        `      ${desk.name ?? desk.tab_id}`,
        ...(desk.panes ?? []).flatMap((pane) =>
          pane.agent && pane.name ? [`        ${pane.name}`] : [],
        ),
      ]),
    ]),
  ];
  const hostBlock = (host: LsResult["hosts"][number]) =>
    [
      `${host.label} — ${host.state}`,
      ...host.runtimes.flatMap(runtimeLines),
      ...(host.state === "empty"
        ? [
            `  No runtime installed. Install ${host.installable_runtimes.map((runtime) => runtime.label).join(" or ")}.`,
          ]
        : []),
    ].join("\n");
  if (!groups) return hosts.map(hostBlock).join("\n");
  const runtimes = new Map(
    hosts.flatMap((host) =>
      host.runtimes.map((runtime) => [runtime.connection_id, runtime] as const),
    ),
  );
  const grouped = new Set(
    groups.flatMap((group) => group.runtimes.map((each) => each.connection_id)),
  );
  return [
    `Group runtimes: ${grouping === "runtime" ? "one per runtime" : "one per machine"}` +
      (buildings === undefined
        ? ""
        : ` (${buildings} Town ${buildings === 1 ? "building" : "buildings"})`),
    ...groups.map((group) =>
      [
        group.share
          ? `${group.label} (${shareMarkText(group.share)})`
          : group.label,
        ...group.runtimes.flatMap((member) =>
          runtimeLines(
            runtimes.get(member.connection_id) ?? {
              connection_id: member.connection_id,
              kind: member.runtime,
              version: null,
              state: "not reported",
              // Its rooms still list: the group carries what World holds.
              ...(member.workspaces ? { workspaces: member.workspaces } : {}),
            },
          ),
        ),
        ...taskLines(group.share_tasks),
        ...driverLines(group.share_drivers),
      ].join("\n"),
    ),
    // Hosts holding no grouped runtime: nothing installed, or not yet grouped.
    ...hosts
      .filter((host) =>
        host.runtimes.every((runtime) => !grouped.has(runtime.connection_id)),
      )
      .map(hostBlock),
    ...(share_containers
      ? [
          "Shared containers",
          ...share_containers.containers.map(
            (container) => `  ${shareContainerLine(container)}`,
          ),
          ...share_containers.retained.map(
            (volume) => `  ${retainedLine(volume)}`,
          ),
          ...[omittedLine(share_containers)].flatMap((line) =>
            line ? [`  ${line}`] : [],
          ),
        ]
      : []),
    ...(shares.length || shares_older_revoked
      ? [
          "Shares",
          ...shares.map((share) => `  ${publishedShareLine(share)}`),
          ...(shares_older_revoked
            ? [`  ${olderRevokedLine(shares_older_revoked)}`]
            : []),
        ]
      : []),
  ].join("\n");
}

/** A shared container's tasks under its host, one line each. */
function taskLines(
  list: NonNullable<LsResult["groups"]>[number]["share_tasks"],
) {
  if (!list) return [];
  const notice = shareTasksNotice(list);
  return [
    `  Tasks${notice ? ` (${notice})` : ""}`,
    ...(list.tasks.length
      ? list.tasks.map((row) => `    ${shareTaskLine(row)}`)
      : ["    No tasks yet."]),
  ];
}

/** Who drives a shared container's terminals; nothing when nobody does. */
function driverLines(
  at: NonNullable<LsResult["groups"]>[number]["share_drivers"],
) {
  if (!at || (at.state === "ready" && !at.terminals.length)) return [];
  const notice =
    at.state === "reading"
      ? " (Reading who drives…)"
      : at.state === "unavailable"
        ? ` (${at.reason ?? "Who drives could not be read."} Shown as last read.)`
        : "";
  return [
    `  Driving${notice}`,
    ...at.terminals.map((entry) => `    ${entry.line}`),
  ];
}
