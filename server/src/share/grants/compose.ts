/**
 * This World's side of every share (openspec share-world, D14 and D15): the
 * direct endpoint the other person's World reaches, the commands that change
 * a share, the minute's check of joined ones and what World publishes.
 */
import {
  REVOKED_SHARES_PAGE,
  SHARE_UID,
  windowShares,
} from "../../../../shared/shareGrants";
import type { Person } from "../../../../shared/shareTasks";
import { parseHostKey } from "../../containers/public-keys";
import { shareContainerName } from "../../containers/share-container";
import { type KeyRun, readShareHostKey } from "../../containers/share-keys";
import type { ShareHostCatalogue } from "../../features/containers/share-host";
import { findShareHost } from "../../features/containers/share-host";
import type { Scheduler } from "../../service/ports";
import type { ShareRecord, SharesPort } from "../../storage/share-store";
import type { LedgerStore } from "../../world/world-ledger";
import { freshLoginKeys } from "../keys/fresh-key";
import type { WorldKeys } from "../keys/world-keys";
import { connectLogin } from "../login/dial";
import { createShareLogins } from "../login/logins";
import type { StartLogin } from "../login/process";
import { createSharedRoutes } from "../login/routes";
import type { DirectNet } from "../net/direct-net";
import { createShareEndpoint } from "../net/endpoint";
import type { PeerCallPorts } from "../peer/client";
import { createPeerHandler } from "../peer/handler";
import { containerInstanceKey, sharedQuestions } from "../peer/questions";
import { createPeerSessions } from "../peer/sessions";
import { createShareCommands, type OwnContainer } from "./commands";
import { type ContainedInstance, createContainment } from "./containment";
import { createDriveLimits } from "./drive-limits";
import { shareHistory } from "./history";
import { createIncomingShareCalls } from "./incoming";
import { sameInviteTarget, shareInviteTargets } from "./invite-targets";
import { createShareLetters } from "./letters";
import { createShareConnections } from "./share-connections";
import { publishedShare } from "./share-record";
import { createSharedHosts } from "./shared-hosts";
import { watchAcceptedShares } from "./watch";

type Verified<T> = { ok: true; value: T } | { ok: false; why: string };

export type SharingPorts = {
  shares: SharesPort;
  /** The direct network, once its library loaded (`../net/iroh.ts`). */
  net(): Promise<Verified<DirectNet>>;
  /** This World's secret key for it, kept in the Vault (`../net/key.ts`). */
  key(): Promise<Verified<Uint8Array>>;
  scheduler: Scheduler;
  now(): number;
  ledger(): LedgerStore;
  /** World's herdr-core connections, shared containers among them. */
  profiles: ShareHostCatalogue;
  /** This World's person, as tasks and drivers name them; null without them. */
  person(): Promise<Person | null>;
  /** One bounded command of a container engine on this computer. */
  engineRun: KeyRun;
  /** Starts one login's process in this World's own container. */
  startLogin: StartLogin;
  /** A new private folder for one share's known-hosts file. */
  makeFolder(uid: string): string;
  /** World's own SSH key and agent: every share container's login, and the key a join sends. */
  keys: WorldKeys;
  /** A container's outbound network as World last read it from the engine; null before any read. */
  networkOf(
    engine: OwnContainer["engine"],
    shareId: string,
  ): import("../../../../shared/containerShare").ShareNetwork | null;
  /** The containers feature's own verbs, by name. */
  containers(
    method: "world.containers.stop" | "world.containers.destroy",
    params: { engine: string; name: string; id?: string },
  ): Promise<unknown>;
  /** What World owes a container changed: shared runs look again at once. */
  runsChanged?(): void;
  questions: Omit<Parameters<typeof sharedQuestions>[0], "instanceKey">;
  /**
   * The engine's immutable id of the container running now for a share
   * name, from World's published inventory; null when none is known.
   */
  instance(container: Pick<ShareRecord, "engine" | "shareId">): string | null;
  publish(): void;
  /** The questions other people's Worlds list changed. */
  lettersChanged(): void;
  log(message: string): void;
  /** Whether the owner turned sharing on; see `ShareCommandPorts`. */
  enabled?(): Promise<boolean>;
};

/**
 * How long a World whose last share was revoked still answers, only to say
 * so: the other World asks every minute, and one that never hears it would
 * go on showing the share.
 */
const REVOKE_NOTICE_MS = 5 * 60_000;
/** How often World looks whether an invitation or a waiting World ran out. */
const EXPIRY_CHECK_MS = 60_000;

/** 26 characters of 32, so 130 random bits. */
const UID_ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";
/** @internal */
export function newShareUid(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(26));
  const uid = `s-${[...bytes].map((byte) => UID_ALPHABET[byte % 32]).join("")}`;
  if (!SHARE_UID.test(uid)) throw new Error("a share id was not formed");
  return uid;
}

export function createSharing(ports: SharingPorts) {
  const { shares, publish, log } = ports;
  const sessions = createPeerSessions();
  /** The instance World's host of the share was added for (`share-host.ts`). */
  const instance = ({
    engine,
    shareId,
  }: Pick<ShareRecord, "engine" | "shareId">) =>
    findShareHost(
      ports.profiles,
      (profile) =>
        profile.container_engine === engine && profile.share_id === shareId,
    )?.container_id;
  const logins = createShareLogins({
    instance,
    start: ports.startLogin,
    run: ports.engineRun,
    scheduler: ports.scheduler,
    now: ports.now,
    held: (share) => containment.holds(share),
    log,
  });
  const owned = () =>
    shares
      .list()
      .filter(({ role, state }) => role === "owner" && state === "active");
  const endpoint = createShareEndpoint({
    net: ports.net,
    key: ports.key,
    scheduler: ports.scheduler,
    serve: (stream, caller) => handler.serve(stream, caller),
    closed() {
      sessions.endAll();
      logins.endAll();
    },
    changed: publish,
    wanted: () =>
      owned().length > 0 ||
      shares
        .list()
        .some(
          ({ role, state, grant, updatedAt }) =>
            role === "owner" &&
            state === "revoked" &&
            grant.node !== null &&
            ports.now() - updatedAt < REVOKE_NOTICE_MS,
        ),
    log,
  });
  const calls: PeerCallPorts = {
    dial: endpoint.dial,
    scheduler: ports.scheduler,
  };
  const routes = createSharedRoutes({
    shares,
    connect: connectLogin(calls),
    keys: ports.keys,
    freshKey: (uid) => freshKey(uid),
    makeFolder: ports.makeFolder,
    scheduler: ports.scheduler,
    now: ports.now,
    log,
    changed: publish,
  });
  const hosts = createSharedHosts({
    shares,
    profiles: ports.profiles,
    routes,
    log,
  });
  const connections = createShareConnections({
    shares,
    coreList: () => ports.profiles.coreList(),
  });
  const { person } = ports;
  const history = shareHistory(ports);
  const ending =
    (method: "world.containers.stop" | "world.containers.destroy") =>
    async ({ engine, shareId, id }: ContainedInstance) => {
      await ports.containers(method, {
        engine,
        name: shareContainerName(shareId),
        // That very container: another made since under its name is not it.
        ...(id ? { id } : {}),
      });
    };
  const containment = createContainment({
    shares,
    containers: {
      stop: ending("world.containers.stop"),
      destroy: ending("world.containers.destroy"),
    },
    instance,
    scheduler: ports.scheduler,
    publish,
    runsChanged: () => ports.runsChanged?.(),
    log,
  });
  /** The container of this World's own that a connection opens, or null. */
  const ownContainer = (connectionId: string): OwnContainer | null => {
    const profile = ports.profiles
      .coreList()
      .find(({ id }) => id === connectionId);
    // Only a shared account can be shared today; per-person access is later.
    return profile?.type === "container" &&
      profile.share_role !== "recipient" &&
      profile.share_access === "shared-account"
      ? {
          engine: profile.container_engine,
          shareId: profile.share_id,
          access: profile.share_access,
        }
      : null;
  };
  /** The connections World published last: what the invite targets name. */
  let published: Parameters<typeof shareInviteTargets>[0]["connections"] = [];
  /** Where an invitation can go now, as the service decides it. */
  const eligibility = () =>
    shareInviteTargets({
      own: ports.profiles.coreList().flatMap(({ id }) => {
        const container = ownContainer(id);
        return container ? [{ connectionId: id, container }] : [];
      }),
      instance: ports.instance,
      network: ({ engine, shareId }) => ports.networkOf(engine, shareId),
      connections: published,
      shares: shares.list(),
      holds: containment.holds,
    });
  /** The key of the instance a share's container runs as now, or null. */
  const instanceKey = (box: Pick<ShareRecord, "engine" | "shareId">) => {
    const id = ports.instance(box);
    return id ? containerInstanceKey({ ...box, id }) : null;
  };
  const questions = sharedQuestions({ ...ports.questions, instanceKey });
  const handler = createPeerHandler({
    now: ports.now,
    self: endpoint.id,
    shares,
    sessions,
    logins,
    operations: {
      ...createIncomingShareCalls({
        shares,
        history,
        now: ports.now,
        logins,
        containment,
        person,
        async hostKey(share) {
          const printed = await readShareHostKey(
            (argv, timeoutMs) => ports.engineRun(argv, { timeoutMs }),
            share,
          );
          return printed.kind === "ok" ? parseHostKey(printed.stdout) : null;
        },
        publish,
      }),
      "asks.list": questions.list,
      "asks.answer": questions.answer,
      "asks.dismiss": questions.dismiss,
    },
    log,
  });
  const watch = watchAcceptedShares({
    ...calls,
    shares,
    history,
    hosts,
    person,
    publish,
    log,
  });
  const commands = createShareCommands({
    ...calls,
    shares,
    endpoint,
    now: ports.now,
    keys: ports.keys,
    checkSoon: watch.checkSoon,
    sessions,
    logins,
    hosts,
    person,
    history,
    newUid: newShareUid,
    container: ownContainer,
    networkOf: ({ engine, shareId }) => ports.networkOf(engine, shareId),
    eligible: (target) => sameInviteTarget(target, eligibility()),
    containment,
    publish,
    log,
    enabled: ports.enabled,
  });
  const freshKey = freshLoginKeys({
    shares,
    keys: ports.keys,
    give: async (command) => commands.submit(command),
  });
  const letters = createShareLetters({
    ...calls,
    shares,
    now: ports.now,
    changed: ports.lettersChanged,
  });
  /** Why a share doesn't work now, where this World knows. */
  const problem = ({ uid, role, state }: ShareRecord) =>
    containment.problem(uid) ??
    (state !== "active"
      ? null
      : role === "owner"
        ? endpoint.problem()
        : (watch.problem(uid) ?? routes.problem(uid)));

  const present = (share: ShareRecord) =>
    publishedShare(
      share,
      problem(share),
      connections.connectionOf(share),
      ports.now(),
    );
  /** What of the shares runs out with time: published again when it did. */
  const expiring = () =>
    JSON.stringify(
      owned().map((share) => {
        const shown = present(share);
        return [
          shown.invite_expires_at ?? null,
          shown.pending?.asked_at ?? null,
        ];
      }),
    );
  let expiryTimer: { cancel(): void } | null = null;
  let expiryShown = "";
  let stopped = false;
  const watchExpiry = () => {
    if (stopped) return;
    const now = expiring();
    if (now !== expiryShown) {
      if (expiryShown) publish();
      expiryShown = now;
    }
    expiryTimer = ports.scheduler.schedule(watchExpiry, EXPIRY_CHECK_MS);
  };

  return {
    /**
     * The shares `world.snapshot` carries: every live one and the most
     * recently revoked (R2-B8). Each finds its connection in one lookup
     * built for this publication (R3-15).
     */
    published: () => {
      const connectionOf = connections.connections();
      return windowShares(shares.list()).shown.map((share) =>
        publishedShare(share, problem(share), connectionOf(share), ports.now()),
      );
    },
    /** Whether the share a connection's container is in still stands (R3-15). */
    standing: connections.standing,
    /** How many older revoked shares are stored and not in the snapshot. */
    olderRevokedCount: () => windowShares(shares.list()).older.length,
    /** One page of the older revoked shares, most recent first. */
    olderRevoked(offset: number) {
      const { older } = windowShares(shares.list());
      const page = older.slice(offset, offset + REVOKED_SHARES_PAGE);
      return {
        shares: page.map(present),
        total: older.length,
        ...(offset + page.length < older.length
          ? { next: offset + page.length }
          : {}),
      };
    },
    /**
     * Whether a container may still run what somebody shut out started, as
     * stopping it failed: no run may use a person's account there.
     */
    uncontained(connectionId: string): boolean {
      const container = ownContainer(connectionId);
      return container !== null && containment.holds(container);
    },
    commands,
    /**
     * Where an invitation can go now, given the connections World publishes
     * (`share_invite`); create checks its target against this again.
     */
    eligibility(connections: typeof published) {
      published = connections;
      return eligibility();
    },
    /** Where a new question was asked: its container's instance, for its grant. */
    provenance(connectionId: string | undefined): string[] {
      const box = connectionId ? ownContainer(connectionId) : null;
      const key = box && instanceKey(box);
      return key ? [key] : [];
    },
    /** Questions asked in containers other people share with this World. */
    letters: letters.asks,
    /** The ways into containers other people share, for World's transports. */
    routes,
    /** What each share lets its recipient drive. */
    driving: createDriveLimits(connections),
    /** Resolves once the hosts of accepted shares are in line with them. */
    hostsSettled: hosts.settled,
    /** Resolves once both have looked for the first time. */
    async start() {
      // What World owed a container when it last stopped, before anything else.
      await containment.resume();
      hosts.settle();
      watchExpiry();
      await Promise.all([endpoint.start(), watch.start(), letters.start()]);
    },
    async stop() {
      stopped = true;
      expiryTimer?.cancel();
      watch.stop();
      letters.stop();
      containment.stop();
      sessions.endAll();
      logins.endAll();
      await Promise.all([endpoint.stop(), routes.closeAll()]);
      // No login's process outlives World.
      await logins.settled();
    },
  };
}

export type Sharing = ReturnType<typeof createSharing>;

/**
 * Where World's publication and `world.command` find sharing: the feature is
 * composed after them, and fills it in. Empty without World storage.
 */
export type SharingSlot = {
  service: Pick<
    Sharing,
    | "published"
    | "standing"
    | "olderRevokedCount"
    | "uncontained"
    | "commands"
    | "driving"
    | "eligibility"
  > | null;
  person: SharingPorts["person"];
};
