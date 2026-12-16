import { expect, test } from "bun:test";
import type { PublicCoreConnectionProfile } from "../../connections/profiles";
import {
  acceptedShare,
  memoryShares,
  revokeShare,
} from "../peer/testing/shares";
import { createShareConnections } from "./share-connections";

const OWN = { ...acceptedShare({}), role: "owner" as const };
const RECEIVED = {
  ...OWN,
  uid: `s-${"c".repeat(26)}`,
  role: "recipient" as const,
};

const profile = (
  id: string,
  part: Partial<PublicCoreConnectionProfile> = {},
): PublicCoreConnectionProfile => ({
  id,
  label: id,
  type: "container",
  runtime: "herdr-core",
  container_engine: OWN.engine,
  share_id: OWN.shareId,
  share_access: OWN.access,
  auto_connect: true,
  core_session: "default",
  core_state_dir: "/workspace/state/herdr-core/default",
  read_only: false,
  ...part,
});

test("a received container with the same name as one's own is never mixed up", () => {
  const shares = memoryShares(OWN, RECEIVED);
  const connections = createShareConnections({
    shares,
    coreList: () => [
      profile("theirs", { share_role: "recipient", share_uid: RECEIVED.uid }),
      profile("mine"),
    ],
  });
  expect(connections.shareAt("mine")?.uid).toBe(OWN.uid);
  expect(connections.shareAt("theirs")?.uid).toBe(RECEIVED.uid);
  expect(connections.shareAt("unknown")).toBeNull();
  const [own, received] = [shares.get(OWN.uid), shares.get(RECEIVED.uid)];
  if (!own || !received) throw new Error("no share");
  expect(connections.connectionOf(own)).toBe("mine");
  expect(connections.connectionOf(received)).toBe("theirs");
});

test("a share without a connection, and one that ended, name none", () => {
  const shares = memoryShares({ ...OWN, state: "revoked" }, RECEIVED);
  const connections = createShareConnections({
    shares,
    coreList: () => [profile("mine")],
  });
  expect(connections.shareAt("mine")).toBeNull();
  for (const share of shares.list())
    expect(connections.connectionOf(share)).toBeNull();
});

test("a publication reads the connections once and each share is one lookup; no share read lists the history (R3-15)", () => {
  const history = (size: number) =>
    Array.from({ length: size }, (_, at) => ({
      ...OWN,
      uid: `s-${String(at).padStart(26, "h")}`,
      state: "revoked" as const,
      grant: { ...OWN.grant, state: "revoked" as const },
    }));
  const visits = (size: number) => {
    const shares = memoryShares(OWN, RECEIVED, ...history(size));
    const count = { list: 0, get: 0, owned: 0, profiles: 0 };
    const connections = createShareConnections({
      shares: {
        get: (uid) => (count.get++, shares.get(uid)),
        activeOwned: (engine, shareId) => (
          count.owned++, shares.activeOwned(engine, shareId)
        ),
      },
      coreList: () => (
        count.profiles++,
        [
          profile("theirs", {
            share_role: "recipient",
            share_uid: RECEIVED.uid,
          }),
          profile("mine"),
        ]
      ),
    });
    const all = shares.list();
    const connectionOf = connections.connections();
    const named = all.map(connectionOf);
    expect(named.filter(Boolean).sort()).toEqual(["mine", "theirs"]);
    return count;
  };
  // However long the history, one pass over the connections and no share read.
  for (const size of [0, 10, 200])
    expect(visits(size)).toEqual({ list: 0, get: 0, owned: 0, profiles: 1 });
});

test("an own share is found by its container through the index, and a revoke takes it out", async () => {
  const shares = memoryShares(OWN);
  expect(shares.activeOwned(OWN.engine, OWN.shareId)?.uid).toBe(OWN.uid);
  expect(shares.activeOwned(OWN.engine, "other")).toBeNull();
  await revokeShare(shares, OWN.uid);
  expect(shares.activeOwned(OWN.engine, OWN.shareId)).toBeNull();
  const connections = createShareConnections({
    shares,
    coreList: () => [profile("mine")],
  });
  expect(connections.standing("mine")()).toBe(true);
});
