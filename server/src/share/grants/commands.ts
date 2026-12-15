/**
 * Creating, changing and revoking a share; what its recipient does with it
 * is in `received.ts` (openspec share-world,
 * D15). Each command is checked against what the view
 * showed, recorded in history, then stored; the stored write is World's
 * observation and is published at once. A command World can't record or
 * store changes nothing.
 */

import type { ShareScope } from "../../../../shared/shareGrants";
import type {
  ShareChange,
  ShareRecord,
  SharesPort,
} from "../../storage/share-store";
import type { PeerListener } from "../peer/listener";
import { formatInvite } from "../peer/protocol";
import type { PeerSessions } from "../peer/sessions";
import type { ShareCommand } from "./command";
import { mayHaveStarted, owing } from "./containment";
import type { ShareHistory } from "./history";
import { createReceivedShares, type ReceivedSharePorts } from "./received";
import { createRevoke, type RevokePorts } from "./revoke";
import { boxOf, changeOf, NOT_STORED } from "./share-record";

/** A shared container of this World's own, by its connection. */
export type OwnContainer = Pick<ShareChange, "engine" | "shareId" | "access">;

export type ShareCommandPorts = {
  shares: SharesPort;
  listener: Pick<PeerListener, "ensure" | "reconcile">;
  sessions: Pick<PeerSessions, "end">;
  history: ShareHistory;
  /** A fresh share identity. */
  newUid(): string;
  /** The container this World started on that connection, or null. */
  container(connectionId: string): OwnContainer | null;
  publish(): void;
  log(message: string): void;
} & RevokePorts &
  ReceivedSharePorts;

/** Stores one change; null when it wasn't stored. */
export type StoreShare = (
  revision: number,
  change: ShareChange,
) => Promise<ShareRecord | null>;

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

  const store: StoreShare = async (revision, change) => {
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
    if (ports.containment.holds(container))
      return refused(
        "What someone you shared this container with started may still run in it; stop the container first.",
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
        member: null,
        loginKey: null,
        hostKey: null,
      },
    });
    // Closes the listener again when nothing was stored to need it.
    await ports.listener.reconcile();
    await settle(saved ? `Offered ${what}` : `Did not share ${what}`);
    if (!saved) return { state: "failed", detail: NOT_STORED };
    ports.publish();
    return { state: "stored", uid, invite: formatInvite({ uid, node, port }) };
  }

  async function changeScopes(
    command: Extract<ShareCommand, { field: "scopes" }>,
  ): Promise<ShareOutcome> {
    const share = shown(command.uid, command.revision);
    if (typeof share === "string") return refused(share);
    const change = `what ${share.grant.person} may do in ${boxOf(share)}: ${share.grant.scopes.join(", ")} → ${command.scopes.join(", ")}`;
    const losesJoin =
      share.grant.scopes.includes("join") && !command.scopes.includes("join");
    // Nobody is let in again while what was started there may still run.
    if (
      command.scopes.includes("join") &&
      !share.grant.scopes.includes("join") &&
      ports.containment.holds(share)
    )
      return refused(
        "What was started in this container may still run; World is stopping it, and join can be given again once it has.",
      );
    // What losing join owes the container is stored with the change itself.
    const due =
      losesJoin && mayHaveStarted(share)
        ? await ports.containment.due(share, "stop")
        : null;
    const settle = await ports.history.begin({
      by: "World",
      command: "share.scopes",
      summary: `Changing ${change}`,
    });
    const saved = await store(
      share.revision,
      owing(
        {
          ...changeOf(share),
          grant: { ...share.grant, scopes: command.scopes },
        },
        due,
      ),
    );
    // What was admitted under the old scopes ends; the next call has the new.
    if (saved) {
      ports.containment.owe(saved);
      ports.sessions.end(share.uid);
    }
    if (!saved) {
      await settle(`Did not change ${change}`);
      return { state: "failed", detail: NOT_STORED };
    }
    ports.publish();
    const detail = await afterScopes(share, saved, command.scopes);
    await settle(`Changed ${change}${detail ? `; ${detail}` : ""}`);
    return { state: "stored", uid: share.uid, ...(detail ? { detail } : {}) };
  }

  /**
   * Ends what was admitted while more was allowed; what the sharer must know
   * of it. Losing `join` stops the container: what the person started there
   * would otherwise run on beside the sharer's next run.
   */
  async function afterScopes(
    before: ShareRecord,
    saved: ShareRecord,
    scopes: readonly ShareScope[],
  ): Promise<string | null> {
    const had = before.grant.scopes;
    if (!had.includes("join") || scopes.includes("join")) {
      if (had.some((scope) => !scopes.includes(scope)))
        ports.logins.end(before.uid);
      return null;
    }
    await ports.logins.shutOut(before);
    if (!saved.containment) return null;
    return (await ports.containment.end(saved))
      ? "Their logins ended, and the container was stopped so nothing they started in it runs on. Start it again in Integrations, Containers."
      : `Their logins ended. ${ports.containment.problem(before.uid)}`;
  }

  const revoke = createRevoke(ports, { shown, store });
  const received = createReceivedShares(ports, store);

  return {
    async submit(command: ShareCommand): Promise<ShareCommandResult> {
      const { id } = command;
      switch (command.field) {
        case "create":
          return { id, ...(await create(command)) };
        case "accept":
          return { id, ...(await received.accept(command)) };
        case "login_key":
          return { id, ...(await received.giveKey(command)) };
        case "leave":
          return { id, ...(await received.leave(command)) };
        case "scopes":
          return { id, ...(await changeScopes(command)) };
        case "revoke":
          return { id, ...(await revoke(command)) };
      }
    },
  };
}
