/**
 * What the person a share was made with does with it in their own World
 * (openspec share-world, D14 and D15): open the invitation link (join), give
 * a new public SSH login key, and leave. Joining dials the sharer's World by
 * the endpoint id in the link, proves the link with its one-time secret and
 * leaves this World waiting until the sharer allows it; the watch then asks
 * how it stands. Only a public key is ever sent.
 */

import { SHARE_NETWORK_WORDS } from "../../../../shared/containerShare";
import { endpointFingerprint } from "../../../../shared/shareGrants";
import { type Person, samePerson } from "../../../../shared/shareTasks";
import { keyFingerprint } from "../../containers/public-keys";
import type { ShareRecord, SharesPort } from "../../storage/share-store";
import { plainError } from "../change";
import { callPeer, type PeerCallPorts, type PeerTarget } from "../peer/client";
import type { ShareCommand } from "./command";
import type { ShareOutcome, StoreShare } from "./commands";
import type { ShareHistory } from "./history";
import {
  boxOf,
  changeOf,
  NOT_STORED,
  parseShareTerms,
  revokedChange,
  type ShareTerms,
  whoOf,
} from "./share-record";
import type { SharedHosts } from "./shared-hosts";

/** Where this World's own public login key comes from (`share/keys/world-keys.ts`). */
type LoginKeys = { publicKey(): Promise<string> };

export type ReceivedSharePorts = PeerCallPorts & {
  shares: Pick<SharesPort, "get">;
  history: ShareHistory;
  hosts: SharedHosts;
  /** This World's person; null where shares have no tasks. */
  person(): Promise<Person | null>;
  /** This World's login key, sent when it joins; absent, it joins without one. */
  keys?: LoginKeys;
  /** Asks the sharer's World soon how a share it just joined stands. */
  checkSoon?(uid: string): void;
  publish(): void;
};

const refused = (detail: string): ShareOutcome => ({
  state: "refused",
  detail,
});

const SAYS_IT_IS_US = "Their World says it is this one; nothing was accepted.";

export function createReceivedShares(
  ports: ReceivedSharePorts,
  store: StoreShare,
) {
  /** This World's part of a share another person made, at the revision shown. */
  const shown = (uid: string, revision: number): ShareRecord | string => {
    const share = ports.shares.get(uid);
    if (!share) return "That share no longer exists.";
    if (share.role !== "recipient")
      return "This World made that share; revoke it instead.";
    return share.revision === revision
      ? share
      : "This share changed since you looked; look again.";
  };

  /** One call to the sharer's World whose answer is the share's terms, or why not. */
  async function termsFrom(
    to: PeerTarget,
    call: "share.join" | "share.accept",
    params: object,
    me: Person,
  ): Promise<ShareTerms | ShareOutcome> {
    const reply = await callPeer(ports, to, call, params);
    if (reply.kind === "revoked")
      return refused(
        call === "share.join"
          ? "That invitation was already used or ended; ask for a new one."
          : "This share was revoked.",
      );
    if (reply.kind === "refused" && call === "share.join")
      return refused(
        `Their World didn't take that invitation; it may be used, replaced or older than a day. Ask for a new one. (${reply.why})`,
      );
    if (reply.kind !== "ok") return refused(reply.why);
    const terms = parseShareTerms(reply.result);
    if (!terms)
      return {
        state: "failed",
        detail: "Their World answered in a form World can't read.",
      };
    return terms.member && samePerson(terms.member, me)
      ? refused(SAYS_IT_IS_US)
      : terms;
  }

  const myself = async (): Promise<Person | ShareOutcome> => {
    try {
      return (
        (await ports.person()) ??
        refused("This World has no name to join a share with.")
      );
    } catch (error) {
      return { state: "failed", detail: plainError(error) };
    }
  };

  /** Opens an invitation: joins, and waits for the sharer to allow it. */
  async function accept(
    command: Extract<ShareCommand, { field: "accept" }>,
  ): Promise<ShareOutcome> {
    const { invite } = command;
    const { uid, endpoint } = invite;
    if (ports.shares.get(uid))
      return refused("This World already has that share.");
    const from = `World ${endpointFingerprint(endpoint)}`;
    const settle = await ports.history.begin({
      by: "World",
      command: "share.accept",
      summary: `Joining a share from ${from}`,
    });
    const fail = async (outcome: ShareOutcome): Promise<ShareOutcome> => {
      await settle(
        `Did not join a share from ${from}: ${outcome.detail ?? ""}`,
      );
      return outcome;
    };
    const me = await myself();
    if ("state" in me) return fail(me);
    // A World that can't make a login key here (World makes none on Windows)
    // still joins: it sees the share and answers, and can't open the container.
    let loginKey: string | null = null;
    try {
      loginKey = (await ports.keys?.publicKey()) ?? null;
    } catch {
      // Opening the container then says it has no key of this World's.
    }
    const terms = await termsFrom(
      { uid, endpoint },
      "share.join",
      {
        secret: invite.secret,
        member: me,
        network: invite.network,
        ...(loginKey ? { login_key: loginKey } : {}),
      },
      me,
    );
    if ("state" in terms) return fail(terms);
    // The person joins with the network the link showed them, or not at all.
    if (terms.network !== invite.network)
      return fail(
        refused(
          `The container now has ${SHARE_NETWORK_WORDS[terms.network].toLowerCase()}, not what the invitation said; ask for a new invitation.`,
        ),
      );
    const saved = await store(0, {
      uid,
      role: "recipient",
      engine: terms.engine,
      shareId: terms.share_id,
      access: terms.access,
      network: terms.network,
      generation: terms.generation,
      state: "active",
      grant: {
        person: endpoint,
        scopes: terms.scopes,
        generation: terms.generation,
        state: terms.pending ? "offered" : "accepted",
        node: endpoint,
        member: terms.member ?? null,
        loginKey,
        hostKey: terms.host_key ?? null,
        invite: null,
        pending: null,
      },
    });
    if (!saved)
      return fail({
        state: "failed",
        detail: `${NOT_STORED} Ask for a new invitation.`,
      });
    await settle(
      [
        `Joined ${boxOf(saved)} from ${whoOf(saved)} (${terms.scopes.join(", ")})`,
        ...(loginKey ? [`with the login key ${keyFingerprint(loginKey)}`] : []),
        ...(terms.pending ? ["; waiting for them to allow it"] : []),
      ].join(" "),
    );
    ports.hosts.settle();
    ports.publish();
    if (terms.pending) ports.checkSoon?.(uid);
    return { state: "stored", uid };
  }

  async function giveKey(
    command: Extract<ShareCommand, { field: "login_key" }>,
  ): Promise<ShareOutcome> {
    const share = shown(command.uid, command.revision);
    if (typeof share === "string") return refused(share);
    const { node } = share.grant;
    if (share.state !== "active" || !node)
      return refused("This share is already revoked.");
    if (share.grant.state !== "accepted")
      return refused("They haven't let you in yet; give a key once they have.");
    const who = whoOf(share);
    const what = `the login key ${keyFingerprint(command.loginKey)} for ${boxOf(share)}`;
    const settle = await ports.history.begin({
      by: "World",
      command: "share.login_key",
      summary: `Giving ${who} ${what}`,
    });
    const me = await myself();
    const terms =
      "state" in me
        ? me
        : await termsFrom(
            { uid: share.uid, endpoint: node },
            "share.accept",
            { member: me, login_key: command.loginKey },
            me,
          );
    if ("state" in terms) {
      await settle(`Did not give ${who} ${what}: ${terms.detail ?? ""}`);
      return terms;
    }
    const hostKey = share.grant.hostKey ?? terms.host_key ?? null;
    const saved = await store(share.revision, {
      ...changeOf(share),
      grant: { ...share.grant, loginKey: command.loginKey, hostKey },
    });
    await settle(
      saved ? `Gave ${who} ${what}` : `${who} has ${what}; not saved here`,
    );
    if (!saved) return { state: "failed", detail: NOT_STORED };
    ports.hosts.settle();
    ports.publish();
    return { state: "stored", uid: share.uid };
  }

  /**
   * Leaves, or stops waiting to be let in: this World lets go first,
   * whatever the other then answers, and its host goes with it. A share
   * already revoked only loses its host.
   */
  async function leave(
    command: Extract<ShareCommand, { field: "leave" }>,
  ): Promise<ShareOutcome> {
    const share = shown(command.uid, command.revision);
    if (typeof share === "string") return refused(share);
    const { uid } = share;
    const { node } = share.grant;
    const who = whoOf(share);
    const what = `${boxOf(share)}, shared by ${who}`;
    const settle = await ports.history.begin({
      by: "World",
      command: "share.leave",
      summary: `Leaving ${what}`,
    });
    const active = share.state === "active";
    if (active && !(await store(share.revision, revokedChange(share)))) {
      await settle(`Did not leave ${what}`);
      return { state: "failed", detail: NOT_STORED };
    }
    ports.publish();
    await ports.hosts.leave(uid);
    // Its host is gone too, so nothing is left here to remove.
    ports.publish();
    const reply =
      active && node
        ? await callPeer(ports, { uid, endpoint: node }, "share.leave")
        : null;
    const unheard = reply?.kind === "unreachable" || reply?.kind === "refused";
    const told = unheard
      ? `${who}'s World couldn't be told, so it still lists you until they revoke it.`
      : "";
    await settle(unheard ? `Left ${what}; ${told}` : `Left ${what}`);
    return { state: "stored", uid, ...(told ? { detail: told } : {}) };
  }

  return { accept, giveKey, leave };
}
