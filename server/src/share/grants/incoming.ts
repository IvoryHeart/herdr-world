/**
 * What the sharer's World does when the other person's World, already
 * admitted (`share/peer/handler.ts`), accepts a share or asks how it stands
 * (openspec share-world, D15).
 */
import type { ShareRecord, SharesPort } from "../../storage/share-store";
import type { AdmittedCall, PeerOperations } from "../peer/handler";
import type { ShareHistory } from "./history";
import { boxOf, changeOf, shareTerms } from "./share-record";

export function createIncomingShareCalls(ports: {
  shares: Pick<SharesPort, "put">;
  history: ShareHistory;
  publish(): void;
}): Pick<PeerOperations, "share.accept" | "share.state"> {
  return {
    /** Binds the offer to the computer it is accepted from, once. */
    async "share.accept"(call: AdmittedCall) {
      const offered = call.current();
      if (offered.grant.state === "accepted") return shareTerms(offered);
      const what = `${boxOf(offered)} (${offered.grant.scopes.join(", ")})`;
      const settle = await ports.history.begin({
        by: call.person.login,
        command: "share.accept",
        summary: `Accepting ${what}`,
      });
      let saved: ShareRecord;
      try {
        // Read again: the offer may have changed while that was recorded.
        const share = call.current();
        saved = await ports.shares.put(share.revision, {
          ...changeOf(share),
          grant: {
            ...share.grant,
            state: "accepted",
            node: call.person.node,
          },
        });
      } catch (error) {
        await settle(`Did not accept ${what}`);
        throw error;
      }
      await settle(`Accepted ${what}`);
      ports.publish();
      return shareTerms(saved);
    },
    "share.state": async (call) => shareTerms(call.current()),
  };
}
