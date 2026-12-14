/**
 * How this World learns that a share it accepted was changed or revoked
 * (openspec share-world, D15): nothing can dial it, so it asks the sharer's
 * World every minute. Only that World's own answer changes anything; one
 * that can't be reached or verified leaves the share as it was.
 */
import type { Scheduler } from "../../service/ports";
import type { ShareRecord, SharesPort } from "../../storage/share-store";
import type { IdentityAdapter } from "../identity/identity";
import { callPeer, type PeerSend } from "../peer/client";
import type { ShareHistory } from "./history";
import {
  boxOf,
  changeOf,
  parseShareTerms,
  revokedChange,
  shareTerms,
} from "./share-record";

const ACCEPTED_SHARES_POLL_MS = 60_000;

export function watchAcceptedShares(ports: {
  shares: SharesPort;
  identity: Pick<IdentityAdapter, "locate">;
  send: PeerSend;
  history: ShareHistory;
  scheduler: Scheduler;
  publish(): void;
  log(message: string): void;
}) {
  let stopped = false;
  let timer: { cancel(): void } | null = null;

  async function check(share: ShareRecord) {
    const { person, node } = share.grant;
    if (node === null) return;
    const reply = await callPeer(
      ports,
      { uid: share.uid, person, node, port: share.port },
      "share.state",
    );
    if (stopped) return;
    if (reply.kind === "revoked") {
      const settle = await ports.history.begin({
        by: person,
        command: "share.revoke",
        summary: `Revoking ${boxOf(share)}`,
      });
      await ports.shares.put(share.revision, revokedChange(share));
      await settle(`Revoked ${boxOf(share)}`);
      ports.publish();
      return;
    }
    const terms = reply.kind === "ok" ? parseShareTerms(reply.result) : null;
    // Another container or generation under this id is not the share accepted.
    if (
      !terms ||
      terms.engine !== share.engine ||
      terms.share_id !== share.shareId ||
      terms.access !== share.access ||
      terms.generation !== share.generation
    )
      return;
    const before = shareTerms(share).scopes.join(", ");
    const after = terms.scopes.join(", ");
    if (before === after) return;
    const change = `what you may do in ${boxOf(share)}: ${before} → ${after}`;
    const settle = await ports.history.begin({
      by: person,
      command: "share.scopes",
      summary: `Changing ${change}`,
    });
    await ports.shares.put(share.revision, {
      ...changeOf(share),
      grant: { ...share.grant, scopes: terms.scopes },
    });
    await settle(`Changed ${change}`);
    ports.publish();
  }

  const checkAll = async () => {
    const accepted = ports.shares
      .list()
      .filter(({ role, state }) => role === "recipient" && state === "active");
    await Promise.all(
      accepted.map((share) =>
        check(share).catch((error) =>
          ports.log(`An accepted share was not checked: ${String(error)}`),
        ),
      ),
    );
  };
  const schedule = () => {
    if (stopped) return;
    timer = ports.scheduler.schedule(
      () => checkAll().finally(schedule),
      ACCEPTED_SHARES_POLL_MS,
    );
  };

  return {
    /** Checks now and then every minute; settles after the first check. */
    start: () => checkAll().finally(schedule),
    stop() {
      stopped = true;
      timer?.cancel();
    },
  };
}
