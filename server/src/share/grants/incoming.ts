/**
 * What the sharer's World does when the other person's World, already
 * admitted (`share/peer/handler.ts`), accepts a share, asks how it stands or
 * leaves it (openspec share-world, D14 and D15). What it says of itself is
 * the other person's word: their name and key are checked here, and neither
 * can stand for this World or change whose World was accepted.
 */
import {
  type Person,
  parsePerson,
  samePerson,
} from "../../../../shared/shareTasks";
import { keyFingerprint, parseLoginKey } from "../../containers/public-keys";
import type { ShareRecord, SharesPort } from "../../storage/share-store";
import type { ShareLogins } from "../login/logins";
import {
  type AcceptParams,
  type AdmittedCall,
  type PeerOperations,
  PeerRefusal,
} from "../peer/handler";
import { type Containment, mayHaveStarted, owing } from "./containment";
import type { ShareHistory } from "./history";
import { boxOf, changeOf, revokedChange, shareTerms } from "./share-record";

export type IncomingSharePorts = {
  shares: Pick<SharesPort, "put">;
  history: ShareHistory;
  logins: Pick<ShareLogins, "shutOut">;
  containment: Pick<Containment, "due" | "owe" | "end">;
  /** This World's person; null where shares have no tasks. */
  person(): Promise<Person | null>;
  /** The running container's host key, or null when it can't be read now. */
  hostKey(share: ShareRecord): Promise<string | null>;
  publish(): void;
};

export function createIncomingShareCalls(
  ports: IncomingSharePorts,
): Pick<PeerOperations, "share.accept" | "share.state" | "share.leave"> {
  /** Who accepts, as they say; never this World, nor another than before. */
  function memberOf(share: ShareRecord, said: unknown, me: Person | null) {
    const member = parsePerson(said);
    if (!member) throw new PeerRefusal("no_person");
    if (me && samePerson(member, me)) throw new PeerRefusal("same_world");
    const before = share.grant.member;
    if (before && !samePerson(before, member))
      throw new PeerRefusal("other_world");
    return member;
  }
  function keyOf(share: ShareRecord, said: string | null) {
    if (said === null) return share.grant.loginKey;
    const key = parseLoginKey(said);
    if (!key) throw new PeerRefusal("bad_key");
    return key;
  }

  /**
   * The terms as they stand, with the container's host key read once, when
   * the person may first join: from then on both Worlds keep the same one.
   */
  async function terms(call: AdmittedCall) {
    const me = await ports.person();
    let share = call.current();
    if (share.grant.scopes.includes("join") && !share.grant.hostKey) {
      const hostKey = await ports.hostKey(share);
      share = call.current();
      if (hostKey && !share.grant.hostKey) {
        share = await ports.shares.put(share.revision, {
          ...changeOf(share),
          grant: { ...share.grant, hostKey },
        });
        ports.publish();
      }
    }
    return shareTerms(share, me);
  }

  return {
    /**
     * Binds the offer to the computer it is accepted from, once. Accepting
     * again from there changes only the person's name and login key.
     */
    async "share.accept"(call: AdmittedCall, said: AcceptParams) {
      const offered = call.current();
      const me = await ports.person();
      const member = memberOf(offered, said.member, me);
      const loginKey = keyOf(offered, said.loginKey);
      const first = offered.grant.state !== "accepted";
      // Accepted only with the network the person was shown (D11).
      if (first && said.network !== null && said.network !== offered.network)
        throw new PeerRefusal("network_changed");
      if (
        !first &&
        loginKey === offered.grant.loginKey &&
        member.name === offered.grant.member?.name
      )
        return terms(call);
      const what = [
        first
          ? `${boxOf(offered)} (${offered.grant.scopes.join(", ")})`
          : `${boxOf(offered)} again`,
        `as ${member.name}`,
        ...(loginKey ? [`with the login key ${keyFingerprint(loginKey)}`] : []),
      ].join(" ");
      const settle = await ports.history.begin({
        by: call.person.login,
        command: "share.accept",
        summary: `Accepting ${what}`,
      });
      let before: ShareRecord;
      try {
        // Read again: the offer may have changed while that was recorded.
        before = call.current();
        await ports.shares.put(before.revision, {
          ...changeOf(before),
          grant: {
            ...before.grant,
            state: "accepted",
            node: call.person.node,
            member,
            loginKey,
          },
        });
      } catch (error) {
        await settle(`Did not accept ${what}`);
        throw error;
      }
      // Logins made with the key this one replaces end with it.
      if (before.grant.loginKey !== loginKey)
        await ports.logins.shutOut(before);
      await settle(`Accepted ${what}`);
      ports.publish();
      return terms(call);
    },
    "share.state": terms,
    /** The person gives the share up; a container they could open is stopped. */
    async "share.leave"(call: AdmittedCall) {
      const what = boxOf(call.current());
      const settle = await ports.history.begin({
        by: call.person.login,
        command: "share.leave",
        summary: `Leaving ${what}`,
      });
      let leaving: ShareRecord;
      let left: ShareRecord;
      try {
        leaving = call.current();
        // What it owes the container is stored with the leave itself.
        const due = mayHaveStarted(leaving)
          ? ports.containment.due(leaving, "stop")
          : null;
        left = await ports.shares.put(
          leaving.revision,
          owing(revokedChange(leaving), due),
        );
      } catch (error) {
        await settle(`Did not leave ${what}`);
        throw error;
      }
      ports.containment.owe(left);
      ports.publish();
      // The key they logged in with, which the leave took off the share.
      await ports.logins.shutOut(leaving);
      const ended = !left.containment
        ? ""
        : (await ports.containment.end(left))
          ? "; the container was stopped, so nothing they started in it runs on"
          : "; the container couldn't be stopped, so what they started in it may still run";
      await settle(`Left ${what}${ended}`);
      return {};
    },
  };
}
