import { expect, test } from "bun:test";
import type { DriveScope } from "../../../../shared/shareDrivers";
import type { ShareScope } from "../../../../shared/shareGrants";
import type { PublicCoreConnectionProfile } from "../../connections/profiles";
import type { ShareDriverCommand } from "../drivers/commands";
import { acceptedShare, memoryShares } from "../peer/testing/shares";
import { fakeContainer } from "../testing/container";
import { BOX, DEV_A, DEV_B, shareWorld } from "../testing/worlds";
import { createDriveLimits } from "./drive-limits";
import { createShareConnections } from "./share-connections";
import { changeOf } from "./share-record";

const TERMINAL = "term-shell";
const DEV_C = { world: "c1b2c3d4e5f60718", name: "Dev C" };

/** One World on the shared container, with its own side of the share. */
function world(
  role: "owner" | "recipient",
  scopes: ShareScope[],
  member = role === "owner" ? DEV_B : DEV_A,
) {
  const share = { ...acceptedShare({ scopes, member }), role };
  const shares = memoryShares(share);
  const profile: PublicCoreConnectionProfile = {
    id: BOX.connection_id,
    label: "Shared container demo",
    type: "container",
    runtime: "herdr-core",
    container_engine: share.engine,
    share_id: share.shareId,
    share_access: share.access,
    ...(role === "recipient" ? { share_role: role, share_uid: share.uid } : {}),
    auto_connect: true,
    core_session: "default",
    core_state_dir: "/workspace/state/herdr-core/default",
    read_only: false,
  };
  const me = role === "owner" ? DEV_A : DEV_B;
  const limits = createDriveLimits(
    createShareConnections({ shares, coreList: () => [profile] }),
  );
  const at = shareWorld(
    fakeContainer(),
    me,
    { now: 0, elapsed: 0 },
    [],
    limits,
  );
  const submit = async (command: ShareDriverCommand) => {
    await at.observe([TERMINAL]);
    return at.driving.commands.submit(command);
  };
  return { ...at, shares, uid: share.uid, submit };
}
const ON = {
  id: "c-1",
  entity: { kind: "share_driver" as const, ...BOX, terminal: TERMINAL },
  expected: "0",
};
const take = (...scopes: DriveScope[]): ShareDriverCommand => ({
  ...ON,
  field: "take",
  value: { scopes },
});
const agree = (
  to: typeof DEV_B,
  ...scopes: DriveScope[]
): ShareDriverCommand => ({ ...ON, field: "agree", value: { to, scopes } });

test("the sharer's World lets nobody agree to more than the share allows, nor to anyone else", async () => {
  const narrow = world("owner", ["join", "drive:prompt"]);
  for (const [command, why] of [
    [
      agree(DEV_B, "drive:prompt", "drive:approve"),
      "doesn't include driving for approvals",
    ],
    [agree(DEV_C, "drive:prompt"), "shared with Dev B (World "],
  ] as const)
    expect(await narrow.submit(command)).toMatchObject({
      state: "refused",
      detail: expect.stringContaining(why),
    });
  expect(narrow.box.drivers).toBeNull();
  // Within the share, the drivers' own rules decide: no agent runs here.
  expect(
    (await narrow.submit(agree(DEV_B, "drive:prompt"))).detail,
  ).not.toContain("doesn't include");
  // The sharer's own driving is never limited by what they share.
  expect(
    await narrow.submit(take("drive:prompt", "drive:approve")),
  ).toMatchObject({ state: "stored" });
});

test("the person's own World takes a terminal only within the share, and stops typing when it is lowered", async () => {
  const none = world("recipient", ["join"]);
  expect(await none.submit(take("drive:prompt"))).toMatchObject({
    state: "refused",
    detail: expect.stringMatching(
      /^Dev A \(World [0-9a-f]{4}(-[0-9a-f]{4}){3}\) hasn't let you drive here for prompts\.$/,
    ),
  });
  expect(none.box.drivers).toBeNull();

  const some = world("recipient", ["join", "drive:prompt"]);
  expect(await some.submit(take("drive:prompt"))).toMatchObject({
    state: "stored",
  });
  const typing = () =>
    some.gate.refusal({
      ...BOX,
      terminal: TERMINAL,
      kind: "typed",
      agent: false,
    });
  expect(typing()).toBeNull();
  const share = some.shares.get(some.uid);
  if (!share) throw new Error("no share");
  await some.shares.put(share.revision, {
    ...changeOf(share),
    grant: { ...share.grant, scopes: ["join"] },
  });
  expect(typing()).toContain("hasn't let you drive here");
});

test("a container shared with nobody is limited by nothing but its drivers' rules", async () => {
  const limits = createDriveLimits(
    createShareConnections({ shares: memoryShares(), coreList: () => [] }),
  );
  expect(limits.scopes("studio", ["drive:prompt"])).toBeNull();
});
