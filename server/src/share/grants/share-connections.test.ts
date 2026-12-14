import { expect, test } from "bun:test";
import type { PublicCoreConnectionProfile } from "../../connections/profiles";
import { acceptedShare, memoryShares } from "../peer/testing/shares";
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
