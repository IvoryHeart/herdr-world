/**
 * The recipient's side of World's own login key (openspec share-world, D14):
 * a share another person accepted holds the key this World gave them, and a
 * restarted World has a new one. Before a login to their container, World
 * gives them its current key with the share's `login_key` command, which is
 * recorded in history like any other, so nobody pastes a key.
 */
import { CoreUnavailableError } from "../../herdr-core/errors";
import type { SharesPort } from "../../storage/share-store";
import type { ShareCommand } from "../grants/command";
import type { ShareOutcome } from "../grants/commands";
import type { WorldKeys } from "./world-keys";

export function freshLoginKeys(ports: {
  shares: Pick<SharesPort, "get">;
  keys: Pick<WorldKeys, "publicKey">;
  /** The share's `login_key` command. */
  give(
    command: Extract<ShareCommand, { field: "login_key" }>,
  ): Promise<ShareOutcome>;
}): (uid: string) => Promise<void> {
  const giving = new Map<string, Promise<void>>();

  async function freshen(uid: string): Promise<void> {
    const share = ports.shares.get(uid);
    // What can't be opened is refused, in its own words, where it is opened.
    if (
      share?.role !== "recipient" ||
      share.state !== "active" ||
      share.grant.state !== "accepted" ||
      !share.grant.scopes.includes("join")
    )
      return;
    const loginKey = await ports.keys.publicKey();
    if (share.grant.loginKey === loginKey) return;
    const outcome = await ports.give({
      id: `world-login-key-${uid}`,
      field: "login_key",
      uid,
      revision: share.revision,
      loginKey,
    });
    if (outcome.state !== "stored")
      throw new CoreUnavailableError(
        outcome.detail ??
          `World couldn't give ${share.grant.person} its login key.`,
      );
  }

  /** Gives the share's sharer this World's current key, once at a time. */
  return (uid) => {
    let running = giving.get(uid);
    if (!running) {
      running = freshen(uid).finally(() => giving.delete(uid));
      giving.set(uid, running);
    }
    return running;
  };
}
