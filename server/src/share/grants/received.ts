/**
 * What the person a share was made with does with it in their own World
 * (openspec share-world, D14 and D15): accept the invitation, give their
 * public SSH login key, and leave. Accepting and giving a key are one call
 * to the sharer's World, whose answer is the share as both then hold it.
 * Only a public key is ever sent; the private one stays where the person's
 * own SSH keeps it, and World neither asks for it nor reads it.
 */
import {
  SHARE_NETWORK_WORDS,
  type ShareNetwork,
} from "../../../../shared/containerShare";
import { type Person, samePerson } from "../../../../shared/shareTasks";
import { keyFingerprint } from "../../containers/public-keys";
import type { ShareRecord, SharesPort } from "../../storage/share-store";
import { plainError } from "../change";
import type { IdentityAdapter } from "../identity/identity";
import { callPeer, type PeerSend, type PeerTarget } from "../peer/client";
import type { ShareCommand } from "./command";
import type { ShareOutcome, StoreShare } from "./commands";
import type { ShareHistory } from "./history";
import type { SharedHosts } from "./shared-hosts";
import {
  boxOf,
  changeOf,
  NOT_STORED,
  parseShareTerms,
  revokedChange,
  type ShareTerms,
} from "./share-record";

export type ReceivedSharePorts = {
  shares: Pick<SharesPort, "get">;
  identity: Pick<IdentityAdapter, "locate">;
  send: PeerSend;
  history: ShareHistory;
  hosts: SharedHosts;
  /** This World's person; null where shares have no tasks. */
  person(): Promise<Person | null>;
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

  /** Accepts at the sharer's World; the terms it answers, or why not. */
  async function acceptAt(
    to: PeerTarget,
    loginKey: string | null,
    /** What the invitation showed; a key given later asks for none. */
    network: ShareNetwork | null = null,
  ): Promise<ShareTerms | ShareOutcome> {
    let me: Person | null;
    try {
      me = await ports.person();
    } catch (error) {
      return { state: "failed", detail: plainError(error) };
    }
    if (!me) return refused("This World has no name to accept a share with.");
    const reply = await callPeer(ports, to, "share.accept", {
      member: me,
      ...(network ? { network } : {}),
      ...(loginKey ? { login_key: loginKey } : {}),
    });
    if (reply.kind === "revoked") return refused("This share was revoked.");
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

  async function accept(
    command: Extract<ShareCommand, { field: "accept" }>,
  ): Promise<ShareOutcome> {
    const { invite, person, loginKey } = command;
    const { uid, node, port } = invite;
    if (ports.shares.get(uid))
      return refused("This World already has that share.");
    const settle = await ports.history.begin({
      by: "World",
      command: "share.accept",
      summary: `Accepting a share from ${person}`,
    });
    const fail = async (outcome: ShareOutcome): Promise<ShareOutcome> => {
      await settle(
        `Did not accept a share from ${person}: ${outcome.detail ?? ""}`,
      );
      return outcome;
    };
    const terms = await acceptAt(
      { uid, person, node, port },
      loginKey,
      invite.network,
    );
    if ("state" in terms) return fail(terms);
    // The person accepts the network the invitation showed them, or nothing.
    if (terms.network !== invite.network)
      return fail(
        refused(
          `The container now has ${SHARE_NETWORK_WORDS[terms.network].toLowerCase()}, not what the invitation said; ask ${person} for a new invitation.`,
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
      port,
      grant: {
        person,
        scopes: terms.scopes,
        generation: terms.generation,
        state: "accepted",
        node,
        member: terms.member ?? null,
        loginKey,
        hostKey: terms.host_key ?? null,
      },
    });
    if (!saved)
      return fail({
        state: "failed",
        detail: `${NOT_STORED} Accept the invitation again.`,
      });
    await settle(
      [
        `Accepted ${boxOf(saved)} from ${person} (${terms.scopes.join(", ")})`,
        ...(loginKey ? [`with the login key ${keyFingerprint(loginKey)}`] : []),
        ...(terms.host_key
          ? [`and its host key ${keyFingerprint(terms.host_key)}`]
          : []),
      ].join(" "),
    );
    ports.hosts.settle();
    ports.publish();
    return { state: "stored", uid };
  }

  async function giveKey(
    command: Extract<ShareCommand, { field: "login_key" }>,
  ): Promise<ShareOutcome> {
    const share = shown(command.uid, command.revision);
    if (typeof share === "string") return refused(share);
    const { person, node } = share.grant;
    if (share.state !== "active" || !node)
      return refused("This share is already revoked.");
    const what = `the login key ${keyFingerprint(command.loginKey)} for ${boxOf(share)}`;
    const settle = await ports.history.begin({
      by: "World",
      command: "share.login_key",
      summary: `Giving ${person} ${what}`,
    });
    const { uid, port } = share;
    const terms = await acceptAt({ uid, person, node, port }, command.loginKey);
    if ("state" in terms) {
      await settle(`Did not give ${person} ${what}: ${terms.detail ?? ""}`);
      return terms;
    }
    const hostKey = share.grant.hostKey ?? terms.host_key ?? null;
    const saved = await store(share.revision, {
      ...changeOf(share),
      grant: { ...share.grant, loginKey: command.loginKey, hostKey },
    });
    await settle(
      saved
        ? `Gave ${person} ${what}`
        : `${person} has ${what}; not saved here`,
    );
    if (!saved) return { state: "failed", detail: NOT_STORED };
    ports.hosts.settle();
    ports.publish();
    return { state: "stored", uid };
  }

  /**
   * Leaves: this World lets go first, whatever the other then answers, and
   * its host goes with it. A share already revoked only loses its host.
   */
  async function leave(
    command: Extract<ShareCommand, { field: "leave" }>,
  ): Promise<ShareOutcome> {
    const share = shown(command.uid, command.revision);
    if (typeof share === "string") return refused(share);
    const { uid, port } = share;
    const { person, node } = share.grant;
    const what = `${boxOf(share)}, shared by ${person}`;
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
        ? await callPeer(ports, { uid, person, node, port }, "share.leave")
        : null;
    const unheard = reply?.kind === "unreachable" || reply?.kind === "refused";
    const told = unheard
      ? `${person}'s World couldn't be told, so it still lists you until ${person} revokes it.`
      : "";
    await settle(unheard ? `Left ${what}; ${told}` : `Left ${what}`);
    return { state: "stored", uid, ...(told ? { detail: told } : {}) };
  }

  return { accept, giveKey, leave };
}
