import { type HostShare, shareMarkText } from "../../../shared/hostShare";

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
    runtimes: {
      connection_id: string;
      runtime: string;
      label: string;
      workspaces?: LsRoom[];
    }[];
  }[];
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
export function lsHuman({ grouping, buildings, groups, hosts }: LsResult) {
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
      ].join("\n"),
    ),
    // Hosts holding no grouped runtime: nothing installed, or not yet grouped.
    ...hosts
      .filter((host) =>
        host.runtimes.every((runtime) => !grouped.has(runtime.connection_id)),
      )
      .map(hostBlock),
  ].join("\n");
}
