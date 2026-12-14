/**
 * Creating, accepting, changing and revoking a share (openspec share-world,
 * D15). Each command is checked against what the view
 * showed, recorded in history, then stored; the stored write is World's
 * observation and is published at once. A command World can't record or
 * store changes nothing.
 */
import type {
  ShareChange,
  ShareRecord,
  SharesPort,
} from "../../storage/share-store";
import type { IdentityAdapter } from "../identity/identity";
import { callPeer, type PeerSend } from "../peer/client";
import type { PeerListener } from "../peer/listener";
import { formatInvite } from "../peer/protocol";
import type { PeerSessions } from "../peer/sessions";
import type { ShareCommand } from "./command";
import type { ShareHistory } from "./history";
import { createRevoke, type RevokePorts } from "./revoke";
import { boxOf, changeOf, NOT_STORED, parseShareTerms } from "./share-record";

/** A shared container of this World's own, by its connection. */
export type OwnContainer = Pick<ShareChange, "engine" | "shareId" | "access">;

export type ShareCommandPorts = {
  shares: SharesPort;
  identity: Pick<IdentityAdapter, "locate">;
  send: PeerSend;
  listener: Pick<PeerListener, "ensure" | "reconcile">;
  sessions: Pick<PeerSessions, "end">;
  history: ShareHistory;
  /** A fresh share identity. */
  newUid(): string;
  /** The container this World started on that connection, or null. */
  container(connectionId: string): OwnContainer | null;
  publish(): void;
  log(message: string): void;
} & RevokePorts;

export type ShareCommandResult = {
  id: string;
  state: "stored" | "refused" | "failed";
  detail?: string;
  uid?: string;
  /** What the sharer gives the other person; it opens nothing by itself. */
  invite?: string;
};

/** A command's outcome, before its id is added. */
export type ShareOutcome = Omit<ShareCommandResult, "id">;

const CHANGED = "This share changed since you looked; look again.";
const GONE = "That share no longer exists.";

export function createShareCommands(ports: ShareCommandPorts) {
  const refused = (detail: string): ShareOutcome => ({
    state: "refused",
    detail,
  });

  /** Stores one change; null when it wasn't stored. */
  const store = async (revision: number, change: ShareChange) => {
    try {
      return await ports.shares.put(revision, change);
    } catch (error) {
      ports.log(`A share was not saved: ${String(error)}`);
      return null;
    }
  };

  /** This World's own active share at the revision shown, or why not. */
  const shown = (uid: string, revision: number): ShareRecord | string => {
    const share = ports.shares.get(uid);
    if (!share) return GONE;
    if (share.role !== "owner")
      return `Only ${share.grant.person}, who shared it, can change this.`;
    if (share.revision !== revision) return CHANGED;
    if (share.state !== "active") return "This share is already revoked.";
    return share;
  };

  async function create(
    command: Extract<ShareCommand, { field: "create" }>,
  ): Promise<ShareOutcome> {
    const container = ports.container(command.connectionId);
    if (!container)
      return refused("That isn't a shared container this World started.");
    const held = ports.shares
      .list()
      .find(
        (share) =>
          share.role === "owner" &&
          share.state === "active" &&
          share.engine === container.engine &&
          share.shareId === container.shareId,
      );
    if (held)
      return refused(
        `This container is already shared with ${held.grant.person}; revoke that first.`,
      );
    const open = await ports.listener.ensure();
    if (!open.ok) return refused(open.why);
    const { node, port } = open.value;
    const what = `${boxOf(container)} with ${command.person} (${command.scopes.join(", ")})`;
    const settle = await ports.history.begin({
      by: "World",
      command: "share.create",
      summary: `Sharing ${what}`,
      connectionId: command.connectionId,
    });
    const uid = ports.newUid();
    const saved = await store(0, {
      uid,
      role: "owner",
      ...container,
      generation: 1,
      state: "active",
      port,
      grant: {
        person: command.person,
        scopes: command.scopes,
        generation: 1,
        state: "offered",
        node: null,
      },
    });
    // Closes the listener again when nothing was stored to need it.
    await ports.listener.reconcile();
    await settle(saved ? `Offered ${what}` : `Did not share ${what}`);
    if (!saved) return { state: "failed", detail: NOT_STORED };
    ports.publish();
    return { state: "stored", uid, invite: formatInvite({ uid, node, port }) };
  }

  async function accept(
    command: Extract<ShareCommand, { field: "accept" }>,
  ): Promise<ShareOutcome> {
    const { uid, node, port } = command.invite;
    if (ports.shares.get(uid))
      return refused("This World already has that share.");
    const settle = await ports.history.begin({
      by: "World",
      command: "share.accept",
      summary: `Accepting a share from ${command.person}`,
    });
    const fail = async (
      state: "refused" | "failed",
      detail: string,
    ): Promise<ShareOutcome> => {
      await settle(`Did not accept a share from ${command.person}: ${detail}`);
      return { state, detail };
    };
    const reply = await callPeer(
      ports,
      { uid, person: command.person, node, port },
      "share.accept",
    );
    if (reply.kind === "revoked")
      return fail("refused", "This share was revoked.");
    if (reply.kind !== "ok") return fail("refused", reply.why);
    const terms = parseShareTerms(reply.result);
    if (!terms)
      return fail("failed", "Their World answered in a form World can't read.");
    const saved = await store(0, {
      uid,
      role: "recipient",
      engine: terms.engine,
      shareId: terms.share_id,
      access: terms.access,
      generation: terms.generation,
      state: "active",
      port,
      grant: {
        person: command.person,
        scopes: terms.scopes,
        generation: terms.generation,
        state: "accepted",
        node,
      },
    });
    if (!saved)
      return fail("failed", `${NOT_STORED} Accept the invitation again.`);
    await settle(
      `Accepted ${boxOf(saved)} from ${command.person} (${terms.scopes.join(", ")})`,
    );
    ports.publish();
    return { state: "stored", uid };
  }

  async function changeScopes(
    command: Extract<ShareCommand, { field: "scopes" }>,
  ): Promise<ShareOutcome> {
    const share = shown(command.uid, command.revision);
    if (typeof share === "string") return refused(share);
    const change = `what ${share.grant.person} may do in ${boxOf(share)}: ${share.grant.scopes.join(", ")} → ${command.scopes.join(", ")}`;
    const settle = await ports.history.begin({
      by: "World",
      command: "share.scopes",
      summary: `Changing ${change}`,
    });
    const saved = await store(share.revision, {
      ...changeOf(share),
      grant: { ...share.grant, scopes: command.scopes },
    });
    // What was admitted under the old scopes ends; the next call has the new.
    if (saved) ports.sessions.end(share.uid);
    await settle(saved ? `Changed ${change}` : `Did not change ${change}`);
    if (!saved) return { state: "failed", detail: NOT_STORED };
    ports.publish();
    return { state: "stored", uid: share.uid };
  }

  const revoke = createRevoke(ports, { shown, store });

  return {
    async submit(command: ShareCommand): Promise<ShareCommandResult> {
      const { id } = command;
      switch (command.field) {
        case "create":
          return { id, ...(await create(command)) };
        case "accept":
          return { id, ...(await accept(command)) };
        case "scopes":
          return { id, ...(await changeScopes(command)) };
        case "revoke":
          return { id, ...(await revoke(command)) };
      }
    },
  };
}
