import { afterEach, expect, test } from "bun:test";
import type { SharedInputCheck } from "../share/drivers/gate";
import { CoreOperationFence } from "./fence";
import type { FloatShellOwner } from "./float-shell";
import { coreInputRefusal } from "./shared-input";
import { coreWorld, until } from "./testing/core-world";
import {
  SHARED_INPUT_ACTIONS,
  type SharedInputDecisions,
} from "../../../shared/shareDriverRules";
import type { DriveScope } from "../../../shared/shareDrivers";
import type { ShareScope } from "../../../shared/shareGrants";
import type { PublicCoreConnectionProfile } from "../connections/profiles";
import { createDriveLimits } from "../share/grants/drive-limits";
import { createShareConnections } from "../share/grants/share-connections";
import { acceptedShare, memoryShares } from "../share/peer/testing/shares";
import { SHARE_FILE_WATCH_MS } from "../share/state-watch";
import { fakeContainer } from "../share/testing/container";
import { BOX, DEV_A, DEV_B, shareWorld } from "../share/testing/worlds";

const REASON = "Dev B is driving this terminal; one driver at a time.";
const worlds: Awaited<ReturnType<typeof coreWorld>>[] = [];
afterEach(async () => {
  for (const world of worlds.splice(0)) await world.dispose();
});

/** A shared container's connection whose check answers `driver.refused`. */
async function sharedCore() {
  const asked: Parameters<SharedInputCheck>[0][] = [];
  const driver: { refused: string | null } = { refused: REASON };
  const world = await coreWorld({
    sharedInput: (input) => {
      asked.push(input);
      return driver.refused;
    },
  });
  worlds.push(world);
  await world.connectShared();
  const address = world.fake.create({
    argv: ["/usr/bin/claude"],
    pid: 52001,
    cwd: "/srv/example",
    foreground: {
      pid: 52001,
      name: "claude",
      argv: ["claude"],
      cwd: "/srv/example",
    },
  });
  const lease = world.lease("share-box");
  await until(() => Boolean(lease.runtime.core.terminal(address)));
  const sent = () =>
    world.fake.calls.filter((call) =>
      ["terminal.send", "terminal.keys"].includes(call.method),
    );
  return { world, address, lease, asked, driver, sent };
}

test("messages, answers and keys reach a shared container only from its driver's World", async () => {
  const { address, lease, asked, driver, sent } = await sharedCore();
  const fence = () => CoreOperationFence.admit(lease, address);
  const cancel = new AbortController().signal;
  const senders = [
    ["message", () => lease.runtime.send(fence(), "Hi", async () => true)],
    [
      "message",
      () =>
        lease.runtime.send(fence(), { text: "Hi", force: false }, { cancel }),
    ],
    [
      "answer",
      () => lease.runtime.send(fence(), { text: "1", force: true }, { cancel }),
    ],
    ["answer", () => lease.runtime.keys(fence(), ["enter"])],
    ["typed", () => lease.runtime.keys(fence(), ["ctrl+c"], true)],
  ] as const;
  for (const [kind, send] of senders) {
    await expect(send()).rejects.toThrow(`agent_not_ready: ${REASON}`);
    expect(asked.at(-1)).toEqual({
      connection_id: "share-box",
      generation: lease.generation,
      terminal: address,
      kind,
      agent: true,
    });
  }
  expect(sent()).toEqual([]);
  driver.refused = null;
  await lease.runtime.send(fence(), "Hi", async () => true);
  expect(sent()).toHaveLength(1);
});

test("a float shell in a shared container takes keys only from its driver's World", async () => {
  const { world, address, lease, driver } = await sharedCore();
  const owner: FloatShellOwner = { send: () => true, buffered: () => 0 };
  const opened = await world.core.floats.open(owner, {
    connectionId: "share-box",
    generation: lease.generation,
    terminal: address,
    size: { cols: 80, rows: 24 },
  });
  const type = () =>
    world.core.floats.input(
      owner,
      opened.stream,
      new TextEncoder().encode("ls\r"),
    );
  expect(type).toThrow(`Not sent: ${REASON}`);
  driver.refused = null;
  type();
  await until(() => world.fake.typed.get(opened.address) === "ls\r");
});

test("only a shared container is checked, and with no check it is refused", () => {
  const refusal = coreInputRefusal({
    shared: (id) => id === "share-box",
    terminal: () => undefined,
  });
  expect(refusal("box", 1, "term-1", "typed")).toBeNull();
  expect(refusal("share-box", 1, "term-1", "typed")).toContain("can't drive");
});

/**
 * R3-9: what World publishes a person may send into each shared terminal is
 * what its dispatch check (the one core asks above) then allows, for every
 * grant, on a plain shell and on the person's own agent.
 */
const SHELL = "term-shell";
const AGENT = "term-agent";
const PANES = [SHELL, { terminal_id: AGENT, agent: "claude" }];

async function recipient(scopes: ShareScope[]) {
  const share = {
    ...acceptedShare({ scopes, member: DEV_A }),
    role: "recipient" as const,
  };
  const shares = memoryShares(share);
  const profile: PublicCoreConnectionProfile = {
    id: BOX.connection_id,
    label: "Shared container demo",
    type: "container",
    runtime: "herdr-core",
    container_engine: share.engine,
    share_id: share.shareId,
    share_access: share.access,
    share_role: "recipient",
    share_uid: share.uid,
    auto_connect: true,
    core_session: "default",
    core_state_dir: "/workspace/state/herdr-core/default",
    read_only: false,
  };
  const limits = createDriveLimits(
    createShareConnections({ shares, coreList: () => [profile] }),
  );
  const box = fakeContainer({ repositories: ["checkout-api"] });
  const clock = { now: 1_000, elapsed: 1_000 };
  const at = shareWorld(box, DEV_B, clock, ["t-bbbb2222"], limits);
  await at.commands.submit({
    id: "create",
    entity: { kind: "share_tasks", ...BOX },
    field: "create",
    expected: "",
    value: { title: "Fix it", body: "", repository: "checkout-api" },
  });
  const claim = await at.runs.claim(BOX, "t-bbbb2222", false);
  await claim.started(AGENT);
  await at.observe(PANES);
  return { ...at, clock };
}

/** Published decisions, and what dispatch says, for every terminal and input. */
function compare(at: Awaited<ReturnType<typeof recipient>>) {
  const shown = at.driversShown(PANES);
  const out: Record<string, SharedInputDecisions> = {};
  for (const terminal of [SHELL, AGENT]) {
    const actions = shown.actions.find((each) => each.terminal === terminal);
    if (!actions) throw new Error(`no actions for ${terminal}`);
    for (const [key, kind] of Object.entries(SHARED_INPUT_ACTIONS))
      expect(actions.input[key as keyof SharedInputDecisions]).toBe(
        at.gate.refusal({
          ...BOX,
          terminal,
          kind,
          agent: terminal === AGENT,
        }),
      );
    out[terminal] = actions.input;
  }
  return { shown, input: out };
}

/** Takes each terminal with the scopes World offers; none when it offers none. */
async function takeOffered(at: Awaited<ReturnType<typeof recipient>>) {
  for (const terminal of [SHELL, AGENT]) {
    const actions = at
      .driversShown(PANES)
      .actions.find((each) => each.terminal === terminal);
    const offer = actions?.offers.find((each) => each.kind === "take");
    const command = {
      id: `take-${terminal}`,
      entity: { kind: "share_driver" as const, ...BOX, terminal },
      expected: "0",
      field: "take" as const,
      value: {
        scopes: offer?.kind === "take" ? offer.scopes : FULL,
      },
    };
    const result = await at.driving.commands.submit(command);
    expect(result.state).toBe(offer ? "stored" : "refused");
  }
}

const FULL: DriveScope[] = ["drive:prompt", "drive:approve"];
const allowed = (input: SharedInputDecisions) =>
  Object.entries(input)
    .filter(([, why]) => why === null)
    .map(([key]) => key)
    .sort();

test.each([
  ["join only", ["join"], [], []],
  [
    "prompts only",
    ["join", "drive:prompt"],
    ["approve", "keys", "prompt"],
    ["prompt"],
  ],
  ["approvals only", ["join", "drive:approve"], [], ["approve"]],
  [
    "prompts and approvals",
    ["join", "drive:prompt", "drive:approve"],
    ["approve", "keys", "prompt"],
    ["approve", "keys", "prompt"],
  ],
] as const)(
  "a %s grant publishes exactly what dispatch allows (R3-9)",
  async (_, scopes, shell, agent) => {
    const at = await recipient([...scopes]);
    compare(at);
    await takeOffered(at);
    const { input, shown } = compare(at);
    expect(allowed(input[SHELL]!)).toEqual([...shell]);
    expect(allowed(input[AGENT]!)).toEqual([...agent]);
    if (!scopes.some((scope) => scope.startsWith("drive:")))
      for (const actions of shown.actions) {
        expect(actions.offers.some((each) => each.kind === "take")).toBe(false);
        expect(actions.why_not).toContain("hasn't let you drive here");
      }
    // The share's tasks can't be read now: World can't say whose agent runs
    // there, and publishes the same refusal dispatch gives.
    at.box.text = "not the share's tasks";
    at.clock.now += SHARE_FILE_WATCH_MS;
    at.clock.elapsed += SHARE_FILE_WATCH_MS;
    await at.observe(PANES);
    const stale = compare(at);
    expect(allowed(stale.input[AGENT]!)).toEqual([]);
  },
);
