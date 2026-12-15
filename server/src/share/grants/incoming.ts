/**
 * What the sharer's World does when the other person's World, already
 * admitted (`share/peer/handler.ts`), joins with an invitation, says its name
 * and key again, asks how it stands or leaves (openspec share-world, D14 and
 * D15). What it says of itself is the other person's word: their name and
 * key are checked here, and neither can stand for this World or change
 * which World was let in; who it is, is the connection's verified id.
 */

import { endpointFingerprint } from "../../../../shared/shareGrants";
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
  type JoinParams,
  NotAdmitted,
  opensInvitation,
  type PeerOperations,
  PeerRefusal,
} from "../peer/handler";
import { type Containment, mayHaveStarted, owing } from "./containment";
import type { ShareHistory } from "./history";
import { boxOf, changeOf, revokedChange, shareTerms } from "./share-record";

export type IncomingSharePorts = {
  shares: Pick<SharesPort, "put">;
  history: ShareHistory;
  now(): number;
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
): Pick<
  PeerOperations,
  "share.join" | "share.accept" | "share.state" | "share.leave"
> {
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

  /** The caller as history names them: their name, if known, and World. */
  const callerOf = (call: AdmittedCall, member?: Person | null) =>
    `${member ? `${member.name} ` : ""}(World ${endpointFingerprint(call.caller.endpoint)})`.trim();

  /**
   * The terms as they stand, with the container's host key read once, when
   * the person may first join: from then on both Worlds keep the same one.
   */
  async function terms(call: AdmittedCall) {
    const me = await ports.person();
    let share = call.current();
    if (
      share.grant.state === "accepted" &&
      share.grant.scopes.includes("join") &&
      !share.grant.hostKey
    ) {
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
     * Opens the invitation: its secret must be the one kept for it, unused
     * and not out of date. The World that opened it waits, recorded in the
     * same write that uses the secret up, until the sharer allows it.
     */
    async "share.join"(call: AdmittedCall, said: JoinParams) {
      const offered = call.current();
      const now = ports.now();
      // The same answer as anyone refused before: the link proves nothing else.
      if (!opensInvitation(offered, said.secret, now)) throw new NotAdmitted();
      const me = await ports.person();
      const member = memberOf(offered, said.member, me);
      const loginKey =
        said.loginKey === null ? null : keyOf(offered, said.loginKey);
      if (said.network !== null && said.network !== offered.network)
        throw new PeerRefusal("network_changed");
      const who = callerOf(call, member);
      const settle = await ports.history.begin({
        by: who,
        command: "share.join",
        summary: `${who} is opening the invitation to ${boxOf(offered)}`,
      });
      let saved: ShareRecord;
      try {
        // Read again: the offer may have changed while that was recorded.
        const before = call.current();
        if (!opensInvitation(before, said.secret, now)) throw new NotAdmitted();
        saved = await ports.shares.put(before.revision, {
          ...changeOf(before),
          grant: {
            ...before.grant,
            invite: null,
            pending: {
              endpoint: call.caller.endpoint,
              member,
              loginKey,
              askedAt: now,
              refused: false,
            },
          },
        });
      } catch (error) {
        await settle(`${who} did not join ${boxOf(offered)}`);
        throw error;
      }
      await settle(
        `${who} asks to join ${boxOf(offered)}${loginKey ? ` with the login key ${keyFingerprint(loginKey)}` : ""}`,
      );
      ports.publish();
      return shareTerms(saved, me);
    },
    /**
     * The World let in says its name or login key again; another World never
     * takes the share over, and the connection already proved which it is.
     */
    async "share.accept"(call: AdmittedCall, said: AcceptParams) {
      const accepted = call.current();
      const me = await ports.person();
      const member = memberOf(accepted, said.member, me);
      const loginKey = keyOf(accepted, said.loginKey);
      if (
        loginKey === accepted.grant.loginKey &&
        member.name === accepted.grant.member?.name
      )
        return terms(call);
      const what = [
        `${boxOf(accepted)} again as ${member.name}`,
        ...(loginKey ? [`with the login key ${keyFingerprint(loginKey)}`] : []),
      ].join(" ");
      const settle = await ports.history.begin({
        by: callerOf(call, member),
        command: "share.accept",
        summary: `Accepting ${what}`,
      });
      let before: ShareRecord;
      try {
        before = call.current();
        await ports.shares.put(before.revision, {
          ...changeOf(before),
          grant: { ...before.grant, member, loginKey },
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
      const first = call.current();
      const what = boxOf(first);
      const by = callerOf(
        call,
        first.grant.member ?? first.grant.pending?.member,
      );
      if (first.grant.state === "offered") {
        // A World that waited gives up: the invitation it used stays used.
        const settle = await ports.history.begin({
          by,
          command: "share.leave",
          summary: `Not waiting any more to join ${what}`,
        });
        try {
          const before = call.current();
          if (before.grant.pending)
            await ports.shares.put(before.revision, {
              ...changeOf(before),
              grant: {
                ...before.grant,
                pending: { ...before.grant.pending, refused: true },
              },
            });
        } catch (error) {
          await settle(`Did not stop waiting to join ${what}`);
          throw error;
        }
        await settle(`Stopped waiting to join ${what}`);
        ports.publish();
        return {};
      }
      const settle = await ports.history.begin({
        by,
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
