import { publishedStatus } from "../../../shared/agentStatus";
import {
  shareDriversOf,
  sharedTerminalLine,
} from "../../../shared/shareDrivers";
import { shareTaskRows } from "../../../shared/shareTaskRows";
import { shareTasksOf } from "../../../shared/shareTasks";
import { cardKey, tabCardKey } from "../../../shared/terminalColor";
import {
  AGENT_ORDER_SETTING_KEY,
  agentOrderOf,
  parseAgentOrderSetting,
} from "../../../shared/worldAgentOrder";
import type { WorldLeafFacts } from "../../../shared/worldFacts";
import { worldReception } from "../../../shared/worldFinished";
import { isTownMaster, profileOf } from "../../../shared/worldProfiles";
import type { WorldSnapshotResult } from "./snapshot";

/**
 * `herdr-world ls`: each connection's rooms, tabs and panes; the hosts World
 * holds; and the hosts (machines) World published, the ones every view
 * lists, with how many Town buildings "Group runtimes" draws. A pane World
 * says needs you is marked, and World's count of what needs you is shown;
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
 * them, beside each runtime's state on it. A shared container's host lists
 * its tasks as World published them (`share_tasks`), each with its owner,
 * handover, helpers and run, and which are yours (shared/shareTaskRows.ts),
 * and who drives its terminals (`share_drivers`, shared/shareDrivers.ts).
 */
export function worldLs(snapshot: WorldSnapshotResult) {
  // World's one "needs you" set (shared/needsYou.ts): a pane it lists.
  const needed = new Set(
    (snapshot.needs_you?.entries ?? []).flatMap((entry) =>
      entry.connection_id && entry.pane_id
        ? [JSON.stringify([entry.connection_id, entry.pane_id])]
        : [],
    ),
  );
  // World's finished, unreviewed agents (shared/worldFinished.ts).
  const finished = new Set(
    (snapshot.finished?.entries ?? []).map((entry) =>
      JSON.stringify([entry.connection_id, entry.pane_id]),
    ),
  );
  const pins = snapshot.pins;
  const profiles = snapshot.profiles;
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
      // What World may do on the host, as every view reads it
      // (shared/worldFacts.ts).
      ...(connection.authority
        ? { host_state: connection.authority.state }
        : {}),
      ...(agentOrderOf(agentOrder, id).length
        ? { agent_order: agentOrderOf(agentOrder, id) }
        : {}),
      workspaces: (connection.snapshot?.workspaces ?? []).map((ws) => ({
        workspace_id: ws.workspace_id,
        label: ws.label,
        // The room's one name (shared/worldFacts.ts).
        ...(typeof ws.name === "string" ? { name: ws.name } : {}),
        ...(pins?.rooms.includes(cardKey(id, String(ws.workspace_id)))
          ? { pinned: true }
          : {}),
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
  const groups = grouping?.hosts.map((group) => ({
    key: group.key,
    label: group.label,
    ...(group.aliases ? { aliases: group.aliases } : {}),
    ...(group.reach ? { reach: group.reach } : {}),
    ...(group.share ? { share: group.share } : {}),
    ...shareTasksField(snapshot, group.members),
    ...shareDriversField(snapshot, group.members),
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
        ...(snapshot.needs_you ? { needs_you: snapshot.needs_you.count } : {}),
        ...(snapshot.needs_you || snapshot.finished
          ? { reception: worldReception(snapshot.needs_you, snapshot.finished) }
          : {}),
        ...(grouping
          ? {
              grouping: grouping.grouping,
              buildings: grouping.groups.length,
              groups,
            }
          : {}),
        ...(snapshot.shares?.length ? { shares: snapshot.shares } : {}),
        ...(snapshot.shares_older_revoked
          ? { shares_older_revoked: snapshot.shares_older_revoked }
          : {}),
        ...(snapshot.share_containers &&
        (snapshot.share_containers.containers.length ||
          snapshot.share_containers.retained.length)
          ? { share_containers: snapshot.share_containers }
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

/** A terminal's title and task summary, as World published them. */
function leafFields(facts: WorldLeafFacts | undefined) {
  if (!facts) return {};
  return {
    title: facts.title,
    ...(facts.task_summary ? { task_summary: facts.task_summary } : {}),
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

/** A shared container's published tasks, on the host group that holds it. */
function shareTasksField(
  snapshot: WorldSnapshotResult,
  members: readonly { connection_id: string }[],
) {
  const published = snapshot.share_tasks;
  const list = members
    .map((member) => shareTasksOf(published, member.connection_id))
    .find((each) => each !== undefined);
  if (!published || !list) return {};
  return {
    share_tasks: {
      state: list.state,
      as_of: list.as_of,
      revision: list.revision,
      ...(list.reason ? { reason: list.reason } : {}),
      tasks: shareTaskRows(list, published.me),
    },
  };
}

/** Who drives a shared container's terminals, on the group that holds it. */
function shareDriversField(
  snapshot: WorldSnapshotResult,
  members: readonly { connection_id: string }[],
) {
  const me = snapshot.share_tasks?.me;
  const at = members
    .map((member) =>
      shareDriversOf(snapshot.share_drivers, member.connection_id),
    )
    .find((each) => each !== undefined);
  if (!me || !at) return {};
  return {
    share_drivers: {
      state: at.state,
      as_of: at.as_of,
      ...(at.reason ? { reason: at.reason } : {}),
      terminals: at.terminals.map((entry) => ({
        ...entry,
        line: sharedTerminalLine(entry, me),
      })),
    },
  };
}
