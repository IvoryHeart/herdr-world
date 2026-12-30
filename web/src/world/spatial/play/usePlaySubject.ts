/**
 * The selected thing as World has it now, and what the card's table reads of
 * it (playTable.ts). A selection whose agent ended, or whose address belongs
 * to another run after a reconnect, is nothing at all.
 */

import { useSyncExternalStore } from "react";
import { useAgentContextFill } from "../../agentContextFill";
import { binnableAgent } from "../../bin/putInBin";
import { canOpenRoomShell } from "../../floatShell";
import { useShownReport } from "../../shownReport";
import type { WorldAsk } from "../../worldAsks";
import { askLeaves } from "../../worldAskTargets";
import type { WorldNeedsYou } from "../../worldNeedsYou";
import type { SpatialQueues } from "../next";
import { townLeaf } from "../peek/townChat";
import type { PlayPorts } from "./playPorts";
import type { PlaySubject } from "./playTable";
import { liveSelection, spatialSelection } from "./selection";

export function usePlaySubject({
  ports,
  queues,
  asks,
  published,
  askId,
}: {
  ports: Pick<PlayPorts, "world" | "office" | "newAgentWhy" | "placeName">;
  queues: SpatialQueues;
  asks: readonly WorldAsk[];
  published: WorldNeedsYou;
  /** The question a find key stopped at, when the agent asks several. */
  askId: string | null;
}) {
  const { world, office } = ports;
  const refs = useSyncExternalStore(
    spatialSelection.subscribe,
    spatialSelection.get,
    spatialSelection.get,
  );
  const ref = liveSelection(refs, office).at(-1) ?? null;
  const agent =
    ref?.kind === "agent"
      ? office.roster.find((entry) => entry.agent.key === ref.key)?.agent
      : undefined;
  const room =
    ref?.kind === "room"
      ? office.rooms.find(({ key }) => key === ref.key)
      : undefined;
  const leaf = townLeaf(world, agent?.nodeId);
  const finished =
    leaf !== null && queues.finished.some(({ leafId }) => leafId === leaf.id);
  const report = useShownReport(leaf, leaf !== null, finished);
  const fill = useAgentContextFill(
    leaf
      ? {
          connectionId: leaf.connectionId,
          generation: leaf.generation,
          paneId: leaf.pane.pane_id,
        }
      : null,
  );
  const mine = leaf
    ? [...askLeaves(asks, world, published)].flatMap(([id, at]) =>
        at === leaf.id ? [id] : [],
      )
    : [];
  const asked = askId && mine.includes(askId) ? askId : (mine[0] ?? null);
  const ask = asks.find(({ id }) => id === asked) ?? null;
  const shell =
    room &&
    office.paneRoster
      .filter(({ device }) => device.roomKey === room.key)
      .map(({ device }) => townLeaf(world, device.nodeId))
      .find((one) => canOpenRoomShell(one));
  const subject = ((): PlaySubject | null => {
    if (agent)
      return {
        kind: "agent",
        stale: agent.stale,
        // A herdr-core agent Chat reaches is answered as a Herdr one is.
        viewOnly:
          agent.viewOnly && !agent.coreChat
            ? { reason: agent.viewOnly.message, watch: agent.viewOnly.watch }
            : null,
        asking:
          ask !== null ||
          (leaf !== null &&
            queues.needs.some(({ leafId }) => leafId === leaf.id)),
        finished,
        canChat: agent.canOpenInSpaces || Boolean(agent.coreChat),
        hasDetails: leaf !== null,
        hasDesk: agent.deskKey !== null,
        newAgent: ports.newAgentWhy(agent.roomKey),
        binnable: binnableAgent(leaf),
      };
    if (room)
      return {
        kind: "room",
        stale: room.stale,
        newAgent: ports.newAgentWhy(room.key),
        shell: shell ? null : "No terminal in this room can open a shell",
      };
    if (ref?.kind === "place")
      return { kind: "place", name: ports.placeName(ref.key) };
    return null;
  })();
  return {
    ref: subject ? ref : null,
    subject,
    agent,
    room,
    leaf,
    ask,
    shell: shell ?? null,
    report,
    fill,
  };
}
