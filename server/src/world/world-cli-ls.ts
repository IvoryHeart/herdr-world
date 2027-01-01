import { publishedStatus } from "../../../shared/agentStatus";
import { harnessColour, harnessName } from "../../../shared/harnessLabels";
import { HARNESS_REGISTRY } from "../../../shared/harnessRegistry";
import {
  endpointAnchors,
  standingRuntimes,
} from "../../../shared/hostGrouping";
import { TOWN_PLAN, townThemeIndex } from "../../../shared/townPlan";
import { terminalKey } from "../../../shared/relations";
import {
  cardKey,
  hostColorKey,
  tabCardKey,
} from "../../../shared/terminalColor";
import {
  AGENT_ORDER_SETTING_KEY,
  agentOrderOf,
  parseAgentOrderSetting,
} from "../../../shared/worldAgentOrder";
import { isTownMaster, profileOf } from "../../../shared/worldProfiles";
import type {
  TerminalAppearance,
  WorldAppearance,
} from "../../../shared/worldAppearance";
import type { WorldLeafFacts } from "../../../shared/worldFacts";
import { taskRunText } from "../../../shared/worldTaskRuns";
import type { WorldSnapshotResult } from "./snapshot";
import { worldReception } from "../../../shared/worldFinished";
import {
  needsYouOn,
  needsYouOnPane,
  needsYouOnPanes,
} from "../../../shared/needsYou";

/**
 * `herdr-world ls`: each connection's rooms, tabs and panes; the hosts World
 * holds; and the hosts (machines) World published, the ones every view
 * lists, with how many Town buildings "Group runtimes" draws. A pane World
 * says needs you is marked, and World's count of what needs you is shown
 * with its open questions (`asks`), placed or not, and what needs you in
 * each room and Town building (shared/needsYou.ts), beside how many of a
 * building's rooms World cannot reach now;
 * so is an agent World says finished and not yet reviewed, and reception's
 * queue in World's order with when each began waiting or finished
 * (`reception`, shared/worldFinished.ts), as Town ranks it.
 * A room or tab World publishes pinned is marked (shared/worldPins.ts), and
 * a connection's manual agent order is the one Spaces shows
 * (shared/worldAgentOrder.ts). An agent shows the profile it was launched
 * from and whether it is the Town master, as World published them
 * (shared/worldProfiles.ts). An agent shows its conversation with its source
 * or reason (world-agent-identity 2.3), and the earlier agent World offers
 * it as ("Same agent as …?", 9.1). Each host lists its sections in the
 * per-host buildings (towns-per-host D1) with their status, as Town shows
 * them, beside each runtime's state on it. Rooms, tabs and terminals carry
 * the colours and looks World resolved (shared/worldAppearance.ts), each only
 * when it has one: without, a view draws World's default for its key.
 */
function projectLs(snapshot: WorldSnapshotResult) {
  // World's one "needs you" set (shared/needsYou.ts): a pane it lists.
  const needed = new Set(
    (snapshot.needs_you?.entries ?? []).flatMap((entry) =>
      entry.connection_id && entry.pane_id
        ? [JSON.stringify([entry.connection_id, entry.pane_id])]
        : [],
    ),
  );
  // How many of its entries sit on each pane: a room counts its own.
  const neededOn = needsYouOnPanes(snapshot.needs_you);
  // World's finished, unreviewed agents (shared/worldFinished.ts).
  const finished = new Set(
    (snapshot.finished?.entries ?? []).map((entry) =>
      JSON.stringify([entry.connection_id, entry.pane_id]),
    ),
  );
  const desks = new Map(
    snapshot.connections
      .flatMap((c) => c.desk_columns ?? [])
      .map((row) => [JSON.stringify([row.connection_id, row.pane_id]), row]),
  );
  const pins = snapshot.pins;
  const profiles = snapshot.profiles;
  const colours = snapshot.appearance?.colours ?? {};
  const terminals = snapshot.appearance?.terminals ?? {};
  const agents = new Map(
    (snapshot.agents ?? []).map((agent) => [agent.agent_id, agent]),
  );
  const agentOrder = parseAgentOrderSetting(
    snapshot.ui_settings?.ui?.[AGENT_ORDER_SETTING_KEY],
  );
  const connections = snapshot.connections.map((connection) => {
    const id = connection.connection_id;
    const workspaceIds = new Set(
      (connection.snapshot?.workspaces ?? []).map((ws) =>
        String(ws.workspace_id),
      ),
    );
    return {
      connection_id: connection.connection_id,
      connection_generation: connection.generation,
      label: connection.label,
      generation: connection.generation,
      current: connection.actionable && !connection.stale,
      // World is still recording the agents its read saw here: IDs and
      // conversations follow in the next revision (#1928).
      ...(connection.agents_reading ? { agents_reading: true } : {}),
      // What World may do on the host, as every view reads it
      // (shared/worldFacts.ts).
      ...(connection.authority
        ? { host_state: connection.authority.state }
        : {}),
      // A host that is not connected: when World tries again, why, and
      // whether Reconnect can try it now, as every view shows it (#1869).
      ...(connection.authority && connection.authority.state !== "ready"
        ? {
            host_connection: {
              ...(connection.authority.retry_at !== undefined
                ? { retry_at: connection.authority.retry_at }
                : {}),
              ...(connection.authority.reason
                ? { reason: connection.authority.reason }
                : {}),
              reconnect: connection.authority.reconnect === true,
            },
          }
        : {}),
      ...(agentOrderOf(agentOrder, id).length
        ? { agent_order: agentOrderOf(agentOrder, id) }
        : {}),
      workspaces: (connection.snapshot?.workspaces ?? []).map((ws) => ({
        workspace_id: ws.workspace_id,
        label: ws.label,
        // The room's one name (shared/worldFacts.ts).
        ...(typeof ws.name === "string" ? { name: ws.name } : {}),
        // What needs you in the room: every question placed on its panes,
        // as many as were asked there, and its blocked agents.
        ...needsYouField(
          (connection.snapshot?.tabs ?? [])
            .filter((tab) => tab.workspace_id === ws.workspace_id)
            .flatMap((tab) =>
              (connection.snapshot?.panes ?? []).filter(
                (pane) => pane.tab_id === tab.tab_id,
              ),
            )
            .reduce(
              (sum, pane) =>
                sum + needsYouOnPane(neededOn, id, String(pane.pane_id)),
              0,
            ),
        ),
        ...(pins?.rooms.includes(cardKey(id, String(ws.workspace_id)))
          ? { pinned: true }
          : {}),
        ...colourField(colours, cardKey(id, String(ws.workspace_id))),
        tabs: (connection.snapshot?.tabs ?? [])
          .filter((tab) => tab.workspace_id === ws.workspace_id)
          .map((tab) => ({
            tab_id: tab.tab_id,
            label: tab.label,
            // World's one name and status for each desk and pane
            // (shared/worldNames.ts, shared/agentStatus.ts).
            name: tab.name,
            ...(pins?.tabs[tabCardKey(id, String(tab.tab_id), workspaceIds)]
              ? { pinned: true }
              : {}),
            ...colourField(
              colours,
              tabCardKey(id, String(tab.tab_id), workspaceIds),
            ),
            panes: (connection.snapshot?.panes ?? [])
              .filter((pane) => pane.tab_id === tab.tab_id)
              .map((pane) => ({
                pane_id: pane.pane_id,
                // World's agent seated here (world-agent-identity 8.3).
                ...(typeof pane.agent_id === "string"
                  ? {
                      agent_id: pane.agent_id,
                      ...(agents.has(pane.agent_id)
                        ? {
                            ...(agents.get(pane.agent_id)?.harness_folder
                              ? {
                                  harness_folder: agents.get(pane.agent_id)
                                    ?.harness_folder,
                                }
                              : {}),
                            conversation: agents.get(pane.agent_id)!
                              .conversation,
                          }
                        : {}),
                      ...(agents.get(pane.agent_id)?.offer
                        ? { offer: agents.get(pane.agent_id)!.offer }
                        : {}),
                    }
                  : {}),
                name: pane.name,
                ...(typeof pane.terminal_id === "string"
                  ? {
                      terminal_id: pane.terminal_id,
                      ...lookFields(
                        terminals[
                          terminalKey({
                            connection_id: id,
                            terminal_id: pane.terminal_id,
                          })
                        ],
                      ),
                    }
                  : {}),
                ...(pane.agent ? { agent: pane.agent } : {}),
                // Its title and task summary, as every view shows them
                // (shared/worldFacts.ts).
                ...leafFields(pane.facts as WorldLeafFacts | undefined),
                ...profileFields(
                  profiles,
                  id,
                  typeof pane.terminal_id === "string"
                    ? pane.terminal_id
                    : undefined,
                ),
                status: publishedStatus(pane.status, connection.stale),
                actions: connection.pane_actions?.[String(pane.pane_id)],
                desk: desks.get(JSON.stringify([id, pane.pane_id])),
                // Its project task run, in the words every view shows.
                ...taskRunField(
                  pane.facts as WorldLeafFacts | undefined,
                  connection.stale === true,
                ),
                ...(needed.has(
                  JSON.stringify([connection.connection_id, pane.pane_id]),
                )
                  ? { needs_you: true }
                  : {}),
                ...(finished.has(
                  JSON.stringify([connection.connection_id, pane.pane_id]),
                )
                  ? { finished: true }
                  : {}),
              })),
          })),
      })),
    };
  });
  // The hosts (machines) every view lists, as World published them, each
  // runtime with the Town building "Group runtimes" draws it in.
  const grouping = snapshot.host_grouping;
  const buildingOf = new Map(
    (grouping?.groups ?? []).flatMap((group) =>
      group.members.map((member) => [member.connection_id, group.key] as const),
    ),
  );
  // Town's buildings in World's order, each with the runtimes drawn in it.
  const standing = standingRuntimes(
    [
      ...new Set([
        ...buildingOf.keys(),
        ...connections.map((connection) => connection.connection_id),
      ]),
    ],
    grouping,
  );
  const buildings = standing.buildings.map(({ key, runtimes }) => {
    const group = grouping?.groups.find((one) => one.key === key);
    // A taken-over view stands, and looks, as its endpoint's anchor.
    const first = endpointAnchors(grouping).get(runtimes[0]!) ?? runtimes[0]!;
    return {
      key,
      label:
        group?.label ??
        connections.find((one) => one.connection_id === runtimes[0])?.label ??
        key,
      host: group?.host ?? null,
      connection_ids: runtimes,
      theme: townThemeIndex(first),
      colour: colours[hostColorKey(first)] ?? null,
      // What needs you here: the questions placed on its runtimes and their
      // blocked agents (shared/needsYou.ts), the badge Town shows on it.
      needs_you: needsYouOn(snapshot.needs_you, runtimes),
      // Its rooms World cannot reach now: what they hold is what World last
      // saw (a host that is not current), however many of it still answer.
      unreachable_rooms: connections
        .filter((one) => runtimes.includes(one.connection_id) && !one.current)
        .flatMap((one) => one.workspaces)
        .filter((room) => room.tabs.some((tab) => tab.panes.length)).length,
    };
  });
  const drawn = new Set(buildings.flatMap((one) => one.connection_ids));
  const groups = grouping?.hosts.map((group) => ({
    key: group.key,
    label: group.label,
    ...(group.aliases ? { aliases: group.aliases } : {}),
    ...(group.reach ? { reach: group.reach } : {}),
    ...(group.colour !== undefined ? { colour: group.colour } : {}),
    sections: (snapshot.sections ?? [])
      .filter((section) => section.host === group.key)
      .map((section) => ({
        id: section.id,
        place: section.place,
        state: section.state,
        count: section.count,
        needs_you: section.needs_you,
        as_of: section.as_of,
        ...(section.reason ? { reason: section.reason } : {}),
        ...(section.fix ? { fix: section.fix } : {}),
        actions: section.actions,
        // Whose facts the section shows, of a host with several runtimes.
        connection_id: section.connection_id,
      })),
    runtimes: group.members.map((member) => ({
      ...member,
      building: buildingOf.get(member.connection_id) ?? null,
      ...connections.find(
        (connection) => connection.connection_id === member.connection_id,
      ),
    })),
  }));
  return snapshot.hosts || grouping
    ? {
        ...(snapshot.needs_you
          ? {
              needs_you: snapshot.needs_you.count,
              // Its open questions, oldest first, each on the pane World
              // placed it on or on none: with the blocked agents in
              // `reception`, every entry the count counts.
              asks: snapshot.needs_you.entries.flatMap((entry) =>
                entry.kind === "ask"
                  ? [
                      {
                        ask_id: entry.ask_id,
                        at: entry.at,
                        ...(entry.connection_id && entry.pane_id
                          ? {
                              connection_id: entry.connection_id,
                              pane_id: entry.pane_id,
                            }
                          : {}),
                      },
                    ]
                  : [],
              ),
            }
          : {}),
        ...(snapshot.needs_you || snapshot.finished
          ? { reception: worldReception(snapshot.needs_you, snapshot.finished) }
          : {}),
        ...(grouping
          ? {
              grouping: grouping.grouping,
              buildings: grouping.groups.length,
              // How World's town arranges its places (shared/townPlan.ts),
              // its buildings, and its agents counted as Town counts them.
              town: {
                ...TOWN_PLAN,
                buildings,
                working: connections
                  .filter((one) => drawn.has(one.connection_id))
                  .flatMap((one) => one.workspaces)
                  .flatMap((room) => room.tabs)
                  .flatMap((tab) => tab.panes)
                  .filter((pane) => pane.agent && pane.status === "working")
                  .length,
                finished: (snapshot.finished?.entries ?? []).filter((entry) =>
                  drawn.has(entry.connection_id),
                ).length,
              },
              groups,
              // Each harness's one name and colour (shared/harnessLabels.ts).
              harnesses: Object.fromEntries(
                HARNESS_REGISTRY.map(({ id }) => [
                  id,
                  { name: harnessName(id), colour: harnessColour(id) },
                ]),
              ),
            }
          : {}),
        hosts: (snapshot.hosts ?? []).map((host) => ({
          ...host,
          runtimes: host.runtimes.map((runtime) => ({
            ...runtime,
            ...connections.find(
              (connection) =>
                connection.connection_id === runtime.connection_id,
            ),
          })),
        })),
        connections,
      }
    : connections;
}

/** A room's needs-you count, only when something there needs you. */
const needsYouField = (count: number) => (count ? { needs_you: count } : {});

/** A terminal's title and task summary, as World published them. */
function leafFields(facts: WorldLeafFacts | undefined) {
  if (!facts) return {};
  return {
    title: facts.title,
    ...(facts.task_summary ? { task_summary: facts.task_summary } : {}),
  };
}

/** A terminal's task run (openspec project-tasks); unknown once stale. */
function taskRunField(facts: WorldLeafFacts | undefined, stale: boolean) {
  const run = facts?.task_run;
  return run ? { task_run: taskRunText(run, stale ? "lost" : "ready") } : {};
}

/** A room's or tab's chosen colour, or the one a spawned tab inherits. */
function colourField(colours: WorldAppearance["colours"], key: string) {
  const colour = colours[key] ?? colours[`~${key}`];
  return colour ? { colour } : {};
}

/** A terminal's colour and look, each only when World resolved one. */
function lookFields(appearance: TerminalAppearance | undefined) {
  return {
    ...(appearance?.colour ? { colour: appearance.colour } : {}),
    ...(appearance?.look ? { look: appearance.look } : {}),
  };
}

/** The launch profile and Town master role World published for a pane. */
function profileFields(
  profiles: WorldSnapshotResult["profiles"],
  connectionId: string,
  terminalId: string | undefined,
) {
  const profile = profileOf(profiles, connectionId, terminalId);
  return {
    ...(profile ? { profile: profile.name ?? profile.profile_id } : {}),
    ...(isTownMaster(profiles, connectionId, terminalId)
      ? { town_master: true }
      : {}),
  };
}

/** Version 1 is additive; removed fields or changed meanings require a bump. */
export const WORLD_CLI_CONTRACT_VERSION = 1;
export function worldLs(snapshot: WorldSnapshotResult) {
  const projected = projectLs(snapshot);
  return {
    contract_version: WORLD_CLI_CONTRACT_VERSION,
    revision: snapshot.revision,
    unchanged: false,
    agents: (snapshot.agents ?? []).map((agent) => ({
      agent_id: agent.agent_id,
      name: agent.name,
      harness: agent.harness,
      state: agent.state,
      seat: agent.seat,
      actions: agent.actions,
      desk: agent.desk,
    })),
    relations: snapshot.relations ?? [],
    teams: snapshot.groups ?? null,
    pull_requests: snapshot.pull_requests ?? [],
    desk_columns: snapshot.connections.flatMap((c) => c.desk_columns ?? []),
    ...(Array.isArray(projected)
      ? { hosts: [], connections: projected }
      : projected),
  };
}
