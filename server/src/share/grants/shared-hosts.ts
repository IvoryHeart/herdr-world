/**
 * The hosts of containers other people share with this World (openspec
 * share-world, D1 and D14): a share with `join` adds its container as a
 * herdr-core host through the profile service, so it is an island of its own
 * in every view with its share mark and role. The profile holds the share's
 * identity and no address, key or option; its way in is asked for at every
 * connect (`../login/routes.ts`). A share that is revoked or loses `join` keeps its host, which then
 * says why it can't be opened; leaving the share removes it.
 */
import type { ContainerCoreConnectionProfile } from "../../connections/container-profile";
import type { ShareHostCatalogue } from "../../features/containers/share-host";
import type { ShareRecord, SharesPort } from "../../storage/share-store";
import type { SharedRouteService } from "../login/routes";
import { whoOf } from "./share-record";

/** A host's name has at most 80 characters (`profile-fields.ts`); this much is a person's. */
const NAME_LENGTH = 28;

/** The start of a name, never half of one character. */
function shortName(name: string): string {
  let short = "";
  for (const character of name) {
    if (short.length + character.length > NAME_LENGTH) break;
    short += character;
  }
  return short.trim();
}

/** @internal The host a recipient's World adds for a share. */
export function sharedHostProfile(
  share: ShareRecord,
): ContainerCoreConnectionProfile {
  const who = share.grant.member?.name ?? whoOf(share);
  return {
    id: `shared-${share.uid}`,
    label: `${share.shareId}, shared by ${shortName(who)}`,
    type: "container",
    runtime: "herdr-core",
    container_engine: share.engine,
    share_id: share.shareId,
    share_access: share.access,
    share_role: "recipient",
    share_uid: share.uid,
    auto_connect: true,
  };
}

export type SharedHosts = {
  /** Brings the hosts in line with the stored shares, in its own time. */
  settle(): void;
  /** Ends a share's logins and removes its host. */
  leave(uid: string): Promise<void>;
  /** Resolves once everything asked so far is done. */
  settled(): Promise<void>;
};

/** Whether a share may be opened, as far as this World knows. */
const opens = ({ state, grant }: ShareRecord) =>
  state === "active" &&
  grant.state === "accepted" &&
  grant.scopes.includes("join") &&
  grant.loginKey !== null &&
  grant.hostKey !== null;

export function createSharedHosts(ports: {
  shares: Pick<SharesPort, "list">;
  profiles: ShareHostCatalogue;
  routes: Pick<SharedRouteService, "close">;
  log(message: string): void;
}): SharedHosts {
  let queue: Promise<void> = Promise.resolve();
  /** The shares that could be opened when last looked at. */
  const opened = new Set<string>();
  const hostOf = (uid: string) =>
    ports.profiles
      .coreList()
      .find(
        (profile) => profile.type === "container" && profile.share_uid === uid,
      );

  async function align(share: ShareRecord) {
    const { uid } = share;
    const could = opened.has(uid);
    if (opens(share)) opened.add(uid);
    else if (could) {
      opened.delete(uid);
      await ports.routes.close(uid);
    }
    const host = hostOf(uid);
    if (!host) {
      // Without `join`, or before the sharer let this World in, there is
      // nothing to open, so no host to look broken.
      if (
        share.state === "active" &&
        share.grant.state === "accepted" &&
        share.grant.scopes.includes("join")
      )
        await ports.profiles.create(sharedHostProfile(share));
    } else if (!could && opens(share)) await ports.profiles.connect(host.id);
  }
  const inTurn = (what: string, work: () => Promise<unknown>) => {
    queue = queue.then(work).then(
      () => undefined,
      (error) => ports.log(`${what}: ${String(error)}`),
    );
    return queue;
  };
  return {
    settle() {
      for (const share of ports.shares.list())
        if (share.role === "recipient")
          void inTurn("A shared container's host was not settled", () =>
            align(share),
          );
    },
    leave: async (uid) => {
      // Before its turn: a connect under way ends with the way in.
      await ports.routes.close(uid);
      await inTurn("A shared container's host was not removed", async () => {
        opened.delete(uid);
        await ports.routes.close(uid);
        const host = hostOf(uid);
        if (host) await ports.profiles.remove(host.id);
      });
    },
    settled: () => queue,
  };
}
