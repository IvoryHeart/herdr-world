/**
 * This World's side of every share (openspec share-world, D14 and D15): the
 * listener the other person's World reaches, the commands that change a
 * share, the minute's check of accepted ones and what World publishes.
 */
import { SHARE_UID } from "../../../../shared/shareGrants";
import type { CoreConnectionProfile } from "../../connections/profiles";
import type { Scheduler } from "../../service/ports";
import type { SharesPort } from "../../storage/share-store";
import type { LedgerStore } from "../../world/world-ledger";
import type { IdentityAdapter } from "../identity/identity";
import type { PeerSend } from "../peer/client";
import { createPeerHandler } from "../peer/handler";
import { createPeerListener, type PeerServe } from "../peer/listener";
import { formatInvite } from "../peer/protocol";
import { sharedQuestions } from "../peer/questions";
import { createPeerSessions } from "../peer/sessions";
import { createShareCommands } from "./commands";
import { shareHistory } from "./history";
import { createIncomingShareCalls } from "./incoming";
import { publishedShare } from "./share-record";
import { watchAcceptedShares } from "./watch";

export type SharingPorts = {
  shares: SharesPort;
  identity: IdentityAdapter;
  serve: PeerServe;
  send: PeerSend;
  scheduler: Scheduler;
  now(): number;
  ledger(): LedgerStore;
  /** World's herdr-core connections, its own shared containers among them. */
  coreList(): readonly CoreConnectionProfile[];
  questions: Parameters<typeof sharedQuestions>[0];
  publish(): void;
  log(message: string): void;
};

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
  const history = shareHistory(ports);
  const owned = () =>
    shares
      .list()
      .filter(({ role, state }) => role === "owner" && state === "active");
  const listener = createPeerListener({
    identity,
    serve: ports.serve,
    scheduler: ports.scheduler,
    handle: (request, address) => handle(request, address),
    wanted: () => owned()[0]?.port ?? null,
    log,
  });
  const questions = sharedQuestions(ports.questions);
  const handle = createPeerHandler({
    now: ports.now,
    identity,
    self: listener.node,
    shares,
    sessions,
    operations: {
      ...createIncomingShareCalls({ shares, history, publish }),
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
    history,
    newUid: newShareUid,
    container(connectionId) {
      const profile = ports.coreList().find(({ id }) => id === connectionId);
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
    },
    publish,
    log,
  });
  const watch = watchAcceptedShares({
    shares,
    identity,
    send,
    history,
    scheduler: ports.scheduler,
    publish,
    log,
  });

  return {
    /** Every share as `world.snapshot` carries it. */
    published: () => shares.list().map(publishedShare),
    commands,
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
      await Promise.all([listener.start(), watch.start()]);
    },
    async stop() {
      watch.stop();
      sessions.endAll();
      await listener.stop();
    },
  };
}

export type Sharing = ReturnType<typeof createSharing>;

/**
 * Where World's publication and `world.command` find sharing: the feature is
 * composed after them, and fills it in. Empty without World storage.
 */
export type SharingSlot = {
  service: Pick<Sharing, "published" | "commands"> | null;
  containerKey: SharingPorts["questions"]["containerKey"];
};
