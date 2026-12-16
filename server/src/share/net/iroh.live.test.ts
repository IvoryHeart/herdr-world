/**
 * Two Worlds on this computer reach each other through real iroh endpoints
 * and n0's public relays (openspec share-world, D14): Dev A invites, Dev B
 * opens the link, Dev A allows it, Dev B's World makes its first call, and
 * one login's bytes go there and back over a stream of the connection. It
 * runs only as a live suite with `HERDR_WORLD_IROH_LIB` naming the library:
 * `HERDR_WORLD_IROH_LIB=<path to iroh .node> bun run test --live
 * server/src/share/net/iroh.live.test.ts`. Each World gets a fresh random
 * key; nothing is stored.
 */
import { afterEach, expect, test } from "bun:test";
import { LIVE } from "../../../../scripts/test-isolation";
import { endpointFingerprint } from "../../../../shared/shareGrants";
import { systemScheduler } from "../../service/clock";
import type { NetworkPlace } from "../grants/testing/worlds";
import { acceptedPair, stopPairs } from "../login/testing/pair";
import { type DirectNet, newSecretKey } from "./direct-net";
import { irohNet } from "./iroh";
import { systemDirectNetLibrary } from "./library";

const live = process.env[LIVE] === "1" && !!process.env.HERDR_WORLD_IROH_LIB;

afterEach(stopPairs);

/** Both Worlds on the one real library, each with its own fresh key. */
async function irohNetwork() {
  const library = systemDirectNetLibrary("/synthetic/unused", process.env);
  const loaded = await library.load();
  if (!loaded.ok) throw new Error(loaded.why);
  const net: DirectNet = irohNet(loaded.value, systemScheduler);
  const keys = new Map<string, Uint8Array>();
  return {
    at(name: string): NetworkPlace {
      if (!keys.has(name)) keys.set(name, newSecretKey());
      return {
        failing: { net: null },
        net: async () => ({ ok: true, value: net }),
        key: async () => ({ ok: true, value: keys.get(name)! }),
      };
    },
  };
}

test.skipIf(!live)(
  "two Worlds meet over real iroh: invite, join, allow, a call and a login's bytes",
  async () => {
    const pair = await acceptedPair({ via: await irohNetwork() });
    const { a, b } = pair;
    // Allowed, and Dev B's World heard so in its first call to Dev A's.
    const [mine] = a.sharing.published();
    const [theirs] = b.sharing.published();
    expect(mine).toMatchObject({ grant: "accepted", role: "owner" });
    expect(theirs).toMatchObject({ grant: "accepted", role: "recipient" });
    // Each names the other by the fingerprint of the id its handshake proved.
    const owner = a.shares.list()[0]!;
    const recipient = b.shares.list()[0]!;
    expect(owner.grant.node).toMatch(/^[0-9a-f]{64}$/);
    expect(recipient.grant.node).toMatch(/^[0-9a-f]{64}$/);
    expect(mine!.person).toBe(endpointFingerprint(owner.grant.node!));
    expect(theirs!.person).toBe(endpointFingerprint(recipient.grant.node!));
    // One login: its bytes reach the echo in Dev A's World and come back.
    const client = await pair.dial();
    await client.echo("SSH-2.0-synthetic over iroh");
    expect(pair.started).toHaveLength(1);
    client.socket.destroy();
    await pair.started[0]?.gone;
  },
  120_000,
);
