/**
 * Creating, changing and revoking a share; what its recipient does with it
 * is in `received.ts` (openspec share-world,
 * D15). Each command is checked against what the view
 * showed, recorded in history, then stored; the stored write is World's
 * observation and is published at once. A command World can't record or
 * store changes nothing.
 */

import {
  SHARE_NETWORK_WORDS,
  type ShareNetwork,
} from "../../../../shared/containerShare";
import type { ShareScope } from "../../../../shared/shareGrants";
import { SHARING_OFF } from "../../../../shared/sharingSetting";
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
  /** Its outbound network, as World last read it from the engine; null before any read. */
  networkOf(container: OwnContainer): ShareNetwork | null;
  /** Whether the service would still invite to this target (`invite-targets.ts`). */
  eligible(target: {
    connection_id: string;
    generation: number;
    container_id: string;
  }): boolean;
  publish(): void;
  log(message: string): void;
  /**
   * Whether the owner turned sharing on (settings.json `ui.sharing`); absent
   * where a test composes sharing on its own. While it is off, no invitation
   * is made or accepted; a share already made can still be changed or ended.
   */
  enabled?(): Promise<boolean>;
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
const TARGET_CHANGED =
  "That container stopped, was made again or reconnected since you looked; choose it again.";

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
    /** Why this container can't be shared now, or null; asked again before saving. */
    const why = (): string | null => {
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
        return `This container is already shared with ${held.grant.person}; revoke that first.`;
      if (ports.containment.holds(container))
        return "What someone you shared this container with started may still run in it; stop the container first.";
      const read = ports.networkOf(container);
      if (!read)
        return "World hasn't read this container from its engine yet; look again in a moment.";
      if (read !== command.network)
        return `This container has ${SHARE_NETWORK_WORDS[read].toLowerCase()}, not what was shown; look again.`;
      return ports.eligible({
        connection_id: command.connectionId,
        generation: command.generation,
        container_id: command.containerId,
      })
        ? null
        : TARGET_CHANGED;
    };
    const before = why();
    if (before) return refused(before);
    // Checked just now: the container has what the view showed.
    const network = command.network;
    const open = await ports.listener.ensure();
    if (!open.ok) return refused(open.why);
    const { node, port } = open.value;
    const what = `${boxOf(container)} with ${command.person} (${command.scopes.join(", ")}; ${SHARE_NETWORK_WORDS[network].toLowerCase()})`;
    const afterListener = why();
    if (afterListener) {
      await ports.listener.reconcile();
      return refused(afterListener);
    }
    const settle = await ports.history.begin({
      by: "World",
      command: "share.create",
      summary: `Sharing ${what}`,
      connectionId: command.connectionId,
    });
    // The container may have stopped, been made again or reconnected meanwhile.
    const beforeSaving = why();
    const uid = ports.newUid();
    const saved = beforeSaving
      ? null
      : await store(0, {
          uid,
          role: "owner",
          ...container,
          network,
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
    if (beforeSaving) return refused(beforeSaving);
    if (!saved) return { state: "failed", detail: NOT_STORED };
    ports.publish();
    return {
      state: "stored",
      uid,
      invite: formatInvite({ uid, node, port, network }),
    };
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
        ? ports.containment.due(share, "stop")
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
   * Another outbound network for the container (D11). It counts like a
   * change of scopes, and needs a new start: the container is stopped, and
   * starts again with the new setting (a start again makes it anew with
   * only that changed), so it never runs on with the old one.
   */
  async function changeNetwork(
    command: Extract<ShareCommand, { field: "network" }>,
  ): Promise<ShareOutcome> {
    const share = shown(command.uid, command.revision);
    if (typeof share === "string") return refused(share);
    const [before, after] = [share.network, command.network].map((each) =>
      SHARE_NETWORK_WORDS[each].toLowerCase(),
    );
    if (share.network === command.network)
      return refused(`This share already has ${after}.`);
    const change = `the network of ${boxOf(share)} shared with ${share.grant.person}: ${before} → ${after}`;
    const settle = await ports.history.begin({
      by: "World",
      command: "share.network",
      summary: `Changing ${change}`,
    });
    // The stop it needs is owed from the same write (R2-A2, R2-C1): nothing
    // runs on with the old setting, across a failure or a restart.
    const saved = await store(
      share.revision,
      owing(
        { ...changeOf(share), network: command.network },
        ports.containment.due(share, "stop"),
      ),
    );
    if (!saved) {
      await settle(`Did not change ${change}`);
      return { state: "failed", detail: NOT_STORED };
    }
    ports.containment.owe(saved);
    // What was admitted with the old setting ends with it.
    ports.sessions.end(share.uid);
    ports.logins.end(share.uid);
    ports.publish();
    const detail = (await ports.containment.end(saved))
      ? `The container was stopped; start it again in Integrations, Containers, and it starts with ${after}.`
      : `${ports.containment.problem(share.uid)} It starts with ${after} once it is started again.`;
    await settle(`Changed ${change}; ${detail}`);
    return { state: "stored", uid: share.uid, detail };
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
      if (
        (command.field === "create" || command.field === "accept") &&
        ports.enabled &&
        !(await ports.enabled())
      )
        return { id, ...refused(SHARING_OFF) };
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
        case "network":
          return { id, ...(await changeNetwork(command)) };
        case "revoke":
          return { id, ...(await revoke(command)) };
      }
    },
  };
}
