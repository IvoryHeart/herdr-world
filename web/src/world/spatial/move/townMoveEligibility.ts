import type {
  OfficeAgent,
  OfficeDesk,
  OfficeRoom,
} from "../../herdrOfficeProjection";

/**
 * A desk moving to another runtime (Herdr TUI ↔ herdr-core) is handed over:
 * its agent resumes there, or starts fresh there after the owner confirms. Within one runtime the runtime's own move keeps
 * it running.
 */
export const needsAgentHandoff = (desk: OfficeDesk, room: OfficeRoom) =>
  desk.tabRef.connectionId !== room.workspaceRef.connectionId;

/** One terminal (an agent or a shell) alone at its desk: what a handoff moves. */
export const canHandoffDesk = (desk: OfficeDesk) =>
  !desk.stale &&
  (desk.canOpenInSpaces || Boolean(desk.coreOpen)) &&
  desk.observedPaneCount === 1 &&
  desk.paneDevices.length === 1;

/**
 * Why the agent at a desk can't be handed over yet: it restarts there, so
 * World moves it only at rest (agent-move.ts `sourceRefusal`, which has the
 * last word).
 */
export function handoffWait(
  desk: OfficeDesk,
  agents: ReadonlyMap<string, OfficeAgent>,
): string | null {
  if (!canHandoffDesk(desk)) return null;
  const agent = [...agents.values()].find((one) => one.deskKey === desk.key);
  if (!agent || ["idle", "done"].includes(agent.semanticStatus)) return null;
  return agent.semanticStatus === "blocked"
    ? "it restarts on another runtime: answer its question first"
    : "it restarts on another runtime: let it finish its work first";
}

export function canMoveDeskToRoom(desk: OfficeDesk, room: OfficeRoom) {
  return (
    !desk.stale &&
    !room.stale &&
    (room.canOpenInSpaces || Boolean(room.coreOpen)) &&
    (needsAgentHandoff(desk, room)
      ? canHandoffDesk(desk)
      : desk.canOpenInSpaces || Boolean(desk.coreOpen))
  );
}
