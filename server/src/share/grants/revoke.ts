/**
 * Ending a share (openspec share-world, D15, task 7.3). The revoke is stored
 * before anything else, so every call is refused from that moment whatever
 * happens next; then open peer calls and logins are cut and the container is
 * stopped or removed, which ends what they started in it and forgets their
 * login key.
 */
import { CONTAINER_ENGINE_LABELS } from "../../../../shared/containerEngine";
import { REVOKE_NOTE } from "../../../../shared/shareGrants";
import type { ShareChange, ShareRecord } from "../../storage/share-store";
import type { PeerListener } from "../peer/listener";
import type { ShareLogins } from "../login/logins";
import type { PeerSessions } from "../peer/sessions";
import type { ShareCommand } from "./command";
import type { OwnContainer, ShareOutcome } from "./commands";
import type { ShareHistory } from "./history";
import { boxOf, NOT_STORED, revokedChange } from "./share-record";

export type RevokePorts = {
  listener: Pick<PeerListener, "reconcile">;
  sessions: Pick<PeerSessions, "end">;
  logins: Pick<ShareLogins, "end" | "shutOut">;
  history: ShareHistory;
  containers: {
    /** Stops it; its workspace is kept. */
    stop(container: OwnContainer): Promise<void>;
    /** Removes it and its host; the workspace volume is kept. */
    destroy(container: OwnContainer): Promise<void>;
  };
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
    how: "archive" | "destroy",
  ): Promise<string> {
    const { engine, shareId, access } = share;
    const container = { engine, shareId, access };
    try {
      if (how === "destroy") {
        await ports.containers.destroy(container);
        return "the container was removed and its workspace kept";
      }
      await ports.containers.stop(container);
      return "the container was stopped and its workspace kept";
    } catch (error) {
      ports.log(`A revoked share's container: ${String(error)}`);
      // Still running, then: at least their key goes out of it.
      await ports.logins.shutOut(share);
      return `${CONTAINER_ENGINE_LABELS[engine]} couldn't ${how === "destroy" ? "remove" : "stop"} the container, so logins already open in it may still run: end it in Integrations, Containers`;
    }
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
    if (!(await of.store(share.revision, revokedChange(share)))) {
      await settle(`Did not revoke ${who}`);
      return { state: "failed", detail: NOT_STORED };
    }
    // Stored first: from here every call is refused, whatever happens next.
    ports.sessions.end(share.uid);
    ports.logins.end(share.uid);
    ports.publish();
    await ports.listener
      .reconcile()
      .catch((error) =>
        ports.log(`The peer listener was not settled: ${String(error)}`),
      );
    const ending = await endContainer(share, command.container);
    await settle(`Revoked ${who}; ${ending}`);
    return {
      state: "stored",
      uid: share.uid,
      detail: `Revoked; ${ending}. ${REVOKE_NOTE}`,
    };
  };
}
