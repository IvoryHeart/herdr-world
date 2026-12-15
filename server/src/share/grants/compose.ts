/**
 * This World's side of every share (openspec share-world, D14 and D15): the
 * listener the other person's World reaches, the commands that change a
 * share, the minute's check of accepted ones and what World publishes.
 */
import { SHARE_UID } from "../../../../shared/shareGrants";
import type { Person } from "../../../../shared/shareTasks";
import { parseHostKey } from "../../containers/public-keys";
import { shareContainerName } from "../../containers/share-container";
import { type KeyRun, readShareHostKey } from "../../containers/share-keys";
import type { ShareHostCatalogue } from "../../features/containers/share-host";
import type { Scheduler } from "../../service/ports";
import type { ShareRecord, SharesPort } from "../../storage/share-store";
import type { LedgerStore } from "../../world/world-ledger";
import type { IdentityAdapter } from "../identity/identity";
import type { ConnectLogin } from "../login/connect";
import { createShareLogins } from "../login/logins";
import type { StartLogin } from "../login/process";
import { createSharedRoutes } from "../login/routes";
import type { PeerSend } from "../peer/client";
import { createPeerHandler } from "../peer/handler";
import { createPeerListener, type PeerServe } from "../peer/listener";
import { formatInvite } from "../peer/protocol";
import { containerInstanceKey, sharedQuestions } from "../peer/questions";
import { createPeerSessions } from "../peer/sessions";
import { createShareCommands, type OwnContainer } from "./commands";
import { createContainment } from "./containment";
import { createDriveLimits } from "./drive-limits";
import { shareHistory } from "./history";
import { createIncomingShareCalls } from "./incoming";
import { createShareLetters } from "./letters";
import { sameInviteTarget, shareInviteTargets } from "./invite-targets";
import { createShareConnections } from "./share-connections";
import { publishedShare } from "./share-record";
import { createSharedHosts } from "./shared-hosts";
import { watchAcceptedShares } from "./watch";

export type SharingPorts = {
  shares: SharesPort;
  identity: IdentityAdapter;
  serve: PeerServe;
  send: PeerSend;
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
  /** Dials one login at the sharer's World. */
  connectLogin: ConnectLogin;
  /** A new private folder for one share's known-hosts file. */
  makeFolder(uid: string): string;
  /** The containers feature's own verbs, by name. */
  containers(
    method: "world.containers.stop" | "world.containers.destroy",
    params: { engine: string; name: string },
  ): Promise<unknown>;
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
};

/**
 * How long a World whose last share was revoked still answers, only to say
 * so: the other World asks every minute, and one that never hears it would
 * go on showing the share.
 */
const REVOKE_NOTICE_MS = 5 * 60_000;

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
  const { shares, identity, send, publish, log } = ports;
  const sessions = createPeerSessions();
  const logins = createShareLogins({
    start: ports.startLogin,
    run: ports.engineRun,
    scheduler: ports.scheduler,
    now: ports.now,
    log,
  });
  const routes = createSharedRoutes({
    shares,
    identity,
    connect: ports.connectLogin,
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
  const owned = () =>
    shares
      .list()
      .filter(({ role, state }) => role === "owner" && state === "active");
  const listener = createPeerListener({
    identity,
    serve: ports.serve,
    scheduler: ports.scheduler,
    handle: (request, address, upgrade) => handle(request, address, upgrade),
    closed() {
      sessions.endAll();
      logins.endAll();
    },
    changed: publish,
    wanted: () =>
      (
        owned()[0] ??
        shares
          .list()
          .find(
            ({ role, state, grant, updatedAt }) =>
              role === "owner" &&
              state === "revoked" &&
              grant.node !== null &&
              ports.now() - updatedAt < REVOKE_NOTICE_MS,
          )
      )?.port ?? null,
    log,
  });
  const ending =
    (method: "world.containers.stop" | "world.containers.destroy") =>
    async ({ engine, shareId }: OwnContainer) => {
      await ports.containers(method, {
        engine,
        name: shareContainerName(shareId),
      });
    };
  const containment = createContainment({
    containers: {
      stop: ending("world.containers.stop"),
      destroy: ending("world.containers.destroy"),
    },
    scheduler: ports.scheduler,
    publish,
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
  const handle = createPeerHandler({
    now: ports.now,
    scheduler: ports.scheduler,
    identity,
    self: listener.node,
    shares,
    sessions,
    logins,
    operations: {
      ...createIncomingShareCalls({
        shares,
        history,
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
  const commands = createShareCommands({
    shares,
    identity,
    send,
    listener,
    sessions,
    logins,
    hosts,
    person,
    history,
    newUid: newShareUid,
    container: ownContainer,
    eligible: (target) => sameInviteTarget(target, eligibility()),
    containment,
    publish,
    log,
  });
  const watch = watchAcceptedShares({
    shares,
    identity,
    send,
    history,
    scheduler: ports.scheduler,
    hosts,
    person,
    publish,
    log,
  });
  const letters = createShareLetters({
    shares,
    identity,
    send,
    scheduler: ports.scheduler,
    now: ports.now,
    changed: ports.lettersChanged,
  });
  /** Why a share doesn't work now, where this World knows. */
  const problem = ({ uid, role, state }: ShareRecord) =>
    containment.problem(uid) ??
    (state !== "active"
      ? null
      : role === "owner"
        ? listener.problem()
        : (watch.problem(uid) ?? routes.problem(uid)));

  return {
    /** Every share as `world.snapshot` carries it. */
    published: () =>
      shares
        .list()
        .map((share) =>
          publishedShare(
            share,
            problem(share),
            connections.connectionOf(share),
          ),
        ),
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
    /** The invitation of an offer again; it names no secret. */
    async invite(uid: string): Promise<string> {
      const offer = owned().find((share) => share.uid === uid);
      if (offer?.grant.state !== "offered")
        throw new Error("That share has no open invitation.");
      const open = await listener.ensure();
      if (!open.ok) throw new Error(open.why);
      return formatInvite({ uid, ...open.value });
    },
    /** Resolves once both have looked for the first time. */
    async start() {
      hosts.settle();
      await Promise.all([listener.start(), watch.start(), letters.start()]);
    },
    async stop() {
      watch.stop();
      letters.stop();
      containment.stop();
      sessions.endAll();
      logins.endAll();
      await Promise.all([listener.stop(), routes.closeAll()]);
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
    "published" | "uncontained" | "commands" | "driving" | "eligibility"
  > | null;
  person: SharingPorts["person"];
};
