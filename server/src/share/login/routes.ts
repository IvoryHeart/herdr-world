/**
 * The recipient's way into containers other people share (openspec
 * share-world, D14): what `ssh` needs to reach one. Each share that may be
 * opened has a relay on loopback (`relay.ts`) and a known-hosts file of its
 * own, in a private folder, holding only the host key pinned for it. The
 * stored share is read again and the sharer's computer verified again before
 * every login, and a share that may not be opened is refused with the one
 * plain reason its host then shows.
 */
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CoreUnavailableError } from "../../herdr-core/errors";
import {
  KNOWN_HOSTS_FILE,
  knownHostLine,
  type SharedRoutes,
  shareRouteOptions,
} from "../../herdr-core/share-route";
import type { RouteSshOptions } from "../../herdr-core/ssh-forward";
import type { Scheduler } from "../../service/ports";
import type { ShareRecord, SharesPort } from "../../storage/share-store";
import type { IdentityAdapter } from "../identity/identity";
import { type WorldKeys, worldLoginOptions } from "../keys/world-keys";
import { findPeer } from "../peer/client";
import { LOGIN_CALL, peerPath } from "../peer/protocol";
import { type ConnectLogin, LoginRefused } from "./connect";
import { type LoginRelay, openLoginRelay } from "./relay";

/** A share this World may open now. */
type Openable = ShareRecord & {
  grant: { node: string; hostKey: string };
};

const refuse = (why: string): never => {
  throw new CoreUnavailableError(why);
};

/** @internal The stored share, or a refusal in words its host shows. */
export function openableShare(share: ShareRecord | null): Openable {
  if (share?.role !== "recipient")
    return refuse("This World no longer has that share.");
  const { person, scopes, loginKey, hostKey, node } = share.grant;
  if (share.state !== "active" || share.grant.state !== "accepted")
    return refuse(`${person} no longer shares this container with you.`);
  if (!scopes.includes("join"))
    return refuse(`${person} hasn't let you open this container.`);
  if (!loginKey)
    return refuse(
      `${person}'s World has no login key of this World's for this container yet.`,
    );
  if (!hostKey || !node)
    return refuse(
      `${person}'s World hasn't sent the container's host key yet; it sends it once the container runs.`,
    );
  return { ...share, grant: { ...share.grant, node, hostKey } };
}

type OpenRoute = { relay: LoginRelay; options: RouteSshOptions };

export function createSharedRoutes(ports: {
  shares: Pick<SharesPort, "get">;
  identity: Pick<IdentityAdapter, "locate">;
  connect: ConnectLogin;
  /** World's own SSH key and agent: the only login `ssh` offers. */
  keys: WorldKeys;
  /** Gives the sharer this World's current login key where they have another. */
  freshKey(uid: string): Promise<void>;
  /** A new private folder for one share's known-hosts file. */
  makeFolder(uid: string): string;
  scheduler: Scheduler;
  now(): number;
  log(message: string): void;
  /** Why a share's logins are refused changed. */
  changed(): void;
}) {
  const open = new Map<string, Promise<OpenRoute>>();
  const folders = new Map<string, string>();
  /** Why each share's last login was refused; `ssh` would hide it. */
  const refusals = new Map<string, string>();
  const noteRefusal = (uid: string, why: string | null) => {
    if ((refusals.get(uid) ?? null) === why) return;
    if (why === null) refusals.delete(uid);
    else refusals.set(uid, why);
    ports.changed();
  };

  /** Where the sharer's World is now, for a share that may be opened now. */
  const locate = async (uid: string) => {
    const { person, node } = openableShare(ports.shares.get(uid)).grant;
    const found = await findPeer(ports.identity, { person, node });
    if (!found.ok) return refuse(found.why);
    // The share may have ended while Tailscale was asked.
    const { port } = openableShare(ports.shares.get(uid));
    return { ...found.value, port, path: peerPath(uid, LOGIN_CALL) };
  };

  async function openRoute(share: Openable): Promise<OpenRoute> {
    const { uid, shareId } = share;
    const { hostKey, person } = share.grant;
    const folder = folders.get(uid) ?? ports.makeFolder(uid);
    folders.set(uid, folder);
    const knownHosts = join(folder, KNOWN_HOSTS_FILE);
    writeFileSync(knownHosts, knownHostLine(shareId, hostKey), { mode: 0o600 });
    const relay = await openLoginRelay({
      async dial(start) {
        try {
          await ports.connect(await locate(uid), start);
          noteRefusal(uid, null);
        } catch (error) {
          if (error instanceof LoginRefused) noteRefusal(uid, error.message);
          throw error;
        }
      },
      scheduler: ports.scheduler,
      now: ports.now,
      refused: (why) =>
        ports.log(`A login to ${person}'s container didn't start: ${why}`),
    });
    return {
      relay,
      options: shareRouteOptions(
        shareId,
        ["ProxyCommand=none", "HostName=127.0.0.1", `Port=${relay.port}`],
        knownHosts,
        await worldLoginOptions(ports.keys, folder),
      ),
    };
  }

  async function close(uid: string): Promise<void> {
    const route = open.get(uid);
    refusals.delete(uid);
    open.delete(uid);
    await (await route?.catch(() => null))?.relay.close();
    const folder = folders.get(uid);
    folders.delete(uid);
    if (folder) rmSync(folder, { recursive: true, force: true });
  }

  const routes: SharedRoutes = {
    async open(uid) {
      // A restarted World has a new key; the sharer is given it first.
      await ports.freshKey(uid);
      const share = openableShare(ports.shares.get(uid));
      // Said here as well as at each login, where `ssh` would hide the reason.
      await locate(uid);
      let route = open.get(uid);
      if (!route) {
        route = openRoute(share);
        open.set(uid, route);
        route.catch(() => open.delete(uid));
      }
      return (await route).options;
    },
  };
  return {
    ...routes,
    /** Why the last login to a share was refused; null once one works. */
    problem: (uid: string) => refusals.get(uid) ?? null,
    /** Ends a share's logins at once and forgets its way in. */
    close,
    closeAll: async () =>
      void (await Promise.all([...open.keys()].map((uid) => close(uid)))),
  };
}

export type SharedRouteService = ReturnType<typeof createSharedRoutes>;
