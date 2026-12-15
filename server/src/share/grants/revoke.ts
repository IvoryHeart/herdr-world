/**
 * Ending a share (openspec share-world, D15, task 7.3). The revoke is stored
 * before anything else, so every call is refused from that moment whatever
 * happens next; then open peer calls and logins are cut and the container is
 * stopped or removed, which ends what they started in it and forgets their
 * login key.
 */
import { REVOKE_NOTE } from "../../../../shared/shareGrants";
import type { ShareChange, ShareRecord } from "../../storage/share-store";
import type { ShareLogins } from "../login/logins";
import type { PeerListener } from "../peer/listener";
import type { PeerSessions } from "../peer/sessions";
import type { ShareCommand } from "./command";
import type { ShareOutcome } from "./commands";
import { type Containment, owing } from "./containment";
import type { ShareHistory } from "./history";
import { boxOf, NOT_STORED, revokedChange } from "./share-record";

export type RevokePorts = {
  listener: Pick<PeerListener, "reconcile">;
  sessions: Pick<PeerSessions, "end">;
  logins: Pick<ShareLogins, "end" | "shutOut">;
  history: ShareHistory;
  containment: Pick<Containment, "due" | "owe" | "end" | "problem" | "holds">;
  publish(): void;
  log(message: string): void;
};

const refusedBecause = (detail: string): ShareOutcome => ({
  state: "refused",
  detail,
});

export function createRevoke(
  ports: RevokePorts,
  of: {
    shown(uid: string, revision: number): ShareRecord | string;
    store(revision: number, change: ShareChange): Promise<ShareRecord | null>;
  },
) {
  /**
   * Stops or removes the container, which also ends every login open in it:
   * its own sshd and each login's processes end with it.
   */
  async function endContainer(
    share: ShareRecord,
    saved: ShareRecord,
    how: "archive" | "destroy",
  ): Promise<string> {
    const destroy = how === "destroy";
    if (await ports.containment.end(saved))
      return `the container was ${destroy ? "removed" : "stopped"} and its workspace kept`;
    // Still running, then: at least their key goes out of it.
    await ports.logins.shutOut(share);
    return `but not complete: ${ports.containment.problem(share.uid)} You can end it in Integrations, Containers`;
  }

  return async function revoke(
    command: Extract<ShareCommand, { field: "revoke" }>,
  ): Promise<ShareOutcome> {
    const share = of.shown(command.uid, command.revision);
    if (typeof share === "string") return refusedBecause(share);
    if (command.container === "destroy" && !command.confirmed)
      return refusedBecause(
        "Removing the container needs your confirmation; stopping it keeps it.",
      );
    const who = `${boxOf(share)} with ${share.grant.person}`;
    const settle = await ports.history.begin({
      by: "World",
      command: "share.revoke",
      summary: `Revoking ${who}`,
    });
    // What it owes the container is stored with the revoke itself.
    const due = await ports.containment.due(
      share,
      command.container === "destroy" ? "destroy" : "stop",
    );
    const saved = await of.store(
      share.revision,
      owing(revokedChange(share), due),
    );
    if (!saved) {
      await settle(`Did not revoke ${who}`);
      return { state: "failed", detail: NOT_STORED };
    }
    // Stored first: from here every call is refused, whatever happens next.
    ports.containment.owe(saved);
    ports.sessions.end(share.uid);
    ports.logins.end(share.uid);
    ports.publish();
    await ports.listener
      .reconcile()
      .catch((error) =>
        ports.log(`The peer listener was not settled: ${String(error)}`),
      );
    const ending = await endContainer(share, saved, command.container);
    await settle(`Revoked ${who}; ${ending}`);
    return {
      state: "stored",
      uid: share.uid,
      detail: `Revoked; ${ending}. ${REVOKE_NOTE}`,
    };
  };
}
