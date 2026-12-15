import { expect, test } from "bun:test";
import type { SharedInputKind } from "../../../../shared/shareDriverRules";
import { shareDriversOf } from "../../../../shared/shareDrivers";
import { SHARE_FILE_WATCH_MS } from "../state-watch";
import { SHARE_RUN_GRACE_MS } from "../tasks/watch";
import { gateReads } from "../testing/container";
import { BOX, DEV_A, DEV_B, twoWorlds } from "../testing/worlds";
import { parseShareDriverCommand, type ShareDriverCommand } from "./commands";
import { shareDriversFile } from "./file";
import { SharedInputGate } from "./gate";
import { DRIVE_HOLD_MS, DRIVE_LAPSE_MS } from "./holds";

type Worlds = ReturnType<typeof twoWorlds>;
type World = Worlds["a"];
type Scope = "drive:prompt" | "drive:approve";

const SHELL = "term-shell";
const AGENT = "term-agent";
const PANES = [SHELL, { terminal_id: AGENT, agent: "claude" }];
const BOTH: Scope[] = ["drive:prompt", "drive:approve"];

let next = 0;
const on = (terminal: string, expected = 0) => ({
  id: `cmd-${(next += 1)}`,
  entity: { kind: "share_driver" as const, ...BOX, terminal },
  expected: String(expected),
});
const take = (
  terminal: string,
  expected = 0,
  scopes: Scope[] = ["drive:prompt"],
): ShareDriverCommand => ({
  ...on(terminal, expected),
  field: "take",
  value: { scopes },
});
const agree = (
  terminal: string,
  expected = 0,
  scopes: Scope[] = ["drive:prompt"],
): ShareDriverCommand => ({
  ...on(terminal, expected),
  field: "agree",
  value: { to: DEV_B, scopes },
});
const plain = (
  field: "release" | "withdraw",
  terminal: string,
  expected: number,
): ShareDriverCommand => ({ ...on(terminal, expected), field, value: "" });

const entries = async (box: Worlds["box"]) =>
  (await shareDriversFile.read(box)).file.terminals;

/** Both Worlds have read both files; Dev A's agent runs in `AGENT`. */
async function started(clockB?: { now: number }) {
  const worlds = twoWorlds(["t-aaaa1111"], clockB);
  const { a, b } = worlds;
  await a.commands.submit({
    id: "create",
    entity: { kind: "share_tasks", ...BOX },
    field: "create",
    expected: "",
    value: { title: "Fix it", body: "", repository: "checkout-api" },
  });
  const claim = await a.runs.claim(BOX, "t-aaaa1111", false);
  await claim.started(AGENT);
  await a.observe(PANES);
  await b.observe(PANES);
  return worlds;
}

/** Both clocks move on by one watch interval. */
const later = (worlds: Worlds, ms = SHARE_FILE_WATCH_MS) => {
  worlds.a.clock.now += ms;
  if (worlds.b.clock !== worlds.a.clock) worlds.b.clock.now += ms;
};

const refusal = (
  world: World,
  terminal: string,
  kind: SharedInputKind = "typed",
) =>
  world.gate.refusal({
    ...BOX,
    terminal,
    kind,
    agent: terminal === AGENT,
  });

test("a plain shell: one driver at a time, and only that World may type", async () => {
  const worlds = await started();
  const { a, b, box } = worlds;
  expect(refusal(a, SHELL)).toContain("Take this terminal");
  expect(await a.driving.commands.submit(take(SHELL))).toMatchObject({
    state: "stored",
  });
  expect(refusal(a, SHELL)).toBeNull();
  // Dev B's view is older than the lock: refused, nothing written.
  const writes = box.writes;
  expect(await b.driving.commands.submit(take(SHELL))).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("changed since you looked"),
  });
  later(worlds);
  expect((await b.observe(PANES)).terminals).toEqual([
    {
      terminal: SHELL,
      revision: 1,
      driver: { by: DEV_A, scopes: ["drive:prompt"], lapsed: false },
    },
  ]);
  expect(await b.driving.commands.submit(take(SHELL, 1))).toMatchObject({
    state: "refused",
    detail: "Dev A is driving this terminal; one driver at a time.",
  });
  expect(box.writes).toBe(writes);
  expect(refusal(b, SHELL)).toBe(
    "Dev A is driving this terminal; one driver at a time.",
  );
  expect(a.ledger.get().changes.at(-1)).toMatchObject({
    command: "share.driver.take",
    actor: { person: DEV_A },
    summary: "Dev A took the plain shell term-shell to drive (prompts)",
  });
});

test("a release lets the next person take it at once", async () => {
  const worlds = await started();
  const { a, b, box } = worlds;
  await a.driving.commands.submit(take(SHELL));
  expect(
    await a.driving.commands.submit(plain("release", SHELL, 1)),
  ).toMatchObject({ state: "stored" });
  expect(await entries(box)).toEqual([]);
  expect(refusal(a, SHELL)).toContain("Take this terminal");
  later(worlds);
  await b.observe(PANES);
  expect(await b.driving.commands.submit(take(SHELL))).toMatchObject({
    state: "stored",
  });
  expect(refusal(b, SHELL)).toBeNull();
});

test("another person's agent: only after its owner agrees, within the scopes agreed", async () => {
  const worlds = await started();
  const { a, b } = worlds;
  expect(await b.driving.commands.submit(take(AGENT))).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("Dev A has not agreed"),
  });
  expect(await a.driving.commands.submit(agree(AGENT))).toMatchObject({
    state: "stored",
  });
  later(worlds);
  await b.observe(PANES);
  expect(await b.driving.commands.submit(take(AGENT, 1, BOTH))).toMatchObject({
    state: "refused",
    detail: "Dev A agreed to you driving this agent for prompts only.",
  });
  expect(await b.driving.commands.submit(take(AGENT, 1))).toMatchObject({
    state: "stored",
  });
  expect(b.ledger.get().changes.at(-1)?.summary).toBe(
    "Dev B took term-agent: Dev A's agent, driven by Dev B (prompts)",
  );
  expect(refusal(b, AGENT, "message")).toBeNull();
  for (const kind of ["answer", "typed"] as const)
    expect(refusal(b, AGENT, kind)).toContain("for prompts only");
  // The owner does not drive it either while Dev B does.
  later(worlds);
  await a.observe(PANES);
  expect(refusal(a, AGENT, "message")).toContain("Dev B is driving");
});

test("a withdrawn agreement: the driver's World stops and releases it on its next read", async () => {
  const worlds = await started();
  const { a, b, box } = worlds;
  await a.driving.commands.submit(agree(AGENT));
  later(worlds);
  await b.observe(PANES);
  await b.driving.commands.submit(take(AGENT, 1));
  later(worlds);
  await a.observe(PANES);
  expect(
    await a.driving.commands.submit(plain("withdraw", AGENT, 2)),
  ).toMatchObject({ state: "stored" });
  // Never two: Dev A can't take it before Dev B's World let go.
  expect(await a.driving.commands.submit(take(AGENT, 3))).toMatchObject({
    state: "refused",
  });
  later(worlds);
  await b.observe(PANES);
  expect(refusal(b, AGENT, "message")).toContain("Take this terminal");
  expect(await entries(box)).toEqual([]);
});

test("a driver renews while it watches, so its lock never lapses", async () => {
  const worlds = await started();
  const { a, b, box } = worlds;
  await a.driving.commands.submit(take(SHELL));
  for (let read = 0; read < 10; read += 1) {
    later(worlds);
    await a.observe(PANES);
    const at = await b.observe(PANES);
    expect(at.terminals[0]?.driver?.lapsed).toBe(false);
    expect(refusal(a, SHELL)).toBeNull();
  }
  const [entry] = await entries(box);
  expect(entry?.driver?.beat).toBe(10);
  // A renewal is not a change a view must re-read for.
  expect(entry?.revision).toBe(1);
});

test.each([0, -86_400_000, 86_400_000])(
  "a vanished World stops first and lapses later, its clock %i ms off",
  async (skew) => {
    const worlds = await started({ now: 1_000_000_000 + skew });
    const { a, b } = worlds;
    await a.driving.commands.submit(take(SHELL));
    await b.observe(PANES);
    for (let waited = 0; waited < DRIVE_LAPSE_MS; ) {
      later(worlds);
      waited += SHARE_FILE_WATCH_MS;
      const at = await b.observe(PANES);
      const took = await b.driving.commands.submit(take(SHELL, 1));
      if (took.state === "stored") {
        expect(waited).toBeGreaterThan(DRIVE_HOLD_MS);
        expect(at.terminals[0]?.driver?.lapsed).toBe(true);
      }
      // Never two Worlds at once.
      expect(refusal(a, SHELL) === null && refusal(b, SHELL) === null).toBe(
        false,
      );
      if (waited >= DRIVE_HOLD_MS) expect(refusal(a, SHELL)).not.toBeNull();
    }
    later(worlds);
    await b.observe(PANES);
    const [entry] = await entries(worlds.box);
    if (entry?.driver?.by.world !== DEV_B.world)
      expect(await b.driving.commands.submit(take(SHELL, 1))).toMatchObject({
        state: "stored",
      });
    expect(refusal(b, SHELL)).toBeNull();
    expect(refusal(a, SHELL)).not.toBeNull();
  },
);

test("a renewal that lands between the check and the write keeps the terminal", async () => {
  const worlds = await started();
  const { a, b, box } = worlds;
  await a.driving.commands.submit(take(SHELL));
  await b.observe(PANES);
  later(worlds);
  await b.observe(PANES);
  later(worlds, DRIVE_LAPSE_MS);
  // Dev A's World wakes and renews while Dev B's take is under way.
  const { file } = await shareDriversFile.read(box);
  const [entry] = file.terminals;
  box.beforeWrite = () => {
    box.drivers = JSON.stringify({
      ...file,
      terminals: [{ ...entry, driver: { ...entry!.driver!, beat: 1 } }],
    });
  };
  expect(await b.driving.commands.submit(take(SHELL, 1))).toMatchObject({
    state: "refused",
    detail: "Dev A is driving this terminal; one driver at a time.",
  });
  expect(refusal(b, SHELL)).not.toBeNull();
});

test("a clock set back never lengthens a lock or shortens a wait", async () => {
  const worlds = await started({ now: 500_000 });
  const { a, b } = worlds;
  await a.driving.commands.submit(take(SHELL));
  await b.observe(PANES);
  a.clock.now -= 5_000;
  expect(refusal(a, SHELL)).not.toBeNull();
  b.clock.now += SHARE_FILE_WATCH_MS;
  await b.observe(PANES);
  b.clock.now -= 400_000;
  expect(await b.driving.commands.submit(take(SHELL, 1))).toMatchObject({
    state: "refused",
  });
});

test("with no browser, a World renews nothing and stops driving", async () => {
  const worlds = await started();
  const { a, box } = worlds;
  await a.driving.commands.submit(take(SHELL));
  a.setWatching(false);
  later(worlds);
  await a.observe(PANES);
  expect((await entries(box))[0]?.driver?.beat).toBe(0);
  later(worlds, DRIVE_HOLD_MS);
  expect(refusal(a, SHELL)).not.toBeNull();
});

test("a restarted World releases the lock it no longer holds", async () => {
  const worlds = await started();
  const { a, box } = worlds;
  await a.driving.commands.submit(take(SHELL));
  a.drivers.holds.drop(BOX, SHELL);
  later(worlds);
  await a.observe(PANES);
  expect(await entries(box)).toEqual([]);
});

test("a lost write answer leaves no lock behind", async () => {
  const worlds = await started();
  const { a, box } = worlds;
  box.loseWriteAnswer = true;
  expect(await a.driving.commands.submit(take(SHELL))).toMatchObject({
    state: "failed",
  });
  box.loseWriteAnswer = false;
  expect(refusal(a, SHELL)).not.toBeNull();
  expect(await entries(box)).toHaveLength(1);
  later(worlds);
  await a.observe(PANES);
  expect(await entries(box)).toEqual([]);
});

test("a read during a take leaves the lock to the take", async () => {
  const worlds = await started();
  const { a, box } = worlds;
  await a.driving.commands.submit(take(SHELL));
  const undo = a.drivers.holds.begin(BOX, SHELL, {
    lease: "zzzzzzzzzzzzzzzz",
    scopes: BOTH,
  });
  later(worlds);
  await a.observe(PANES);
  expect(await entries(box)).toHaveLength(1);
  undo();
  // The take failed: the lock it had is still the file's and still held.
  expect(refusal(a, SHELL)).toBeNull();
});

test("what runs there changed: nothing is sent and the lock is released", async () => {
  const worlds = await started();
  const { a, box } = worlds;
  await a.driving.commands.submit(take(SHELL, 0, BOTH));
  const swapped = [{ terminal_id: SHELL, agent: "claude" }];
  expect(
    a.gate.refusal({ ...BOX, terminal: SHELL, kind: "typed", agent: true }),
  ).toContain("changed since you took it");
  later(worlds);
  await a.observe(swapped);
  expect((await entries(box)).some((entry) => entry.terminal === SHELL)).toBe(
    false,
  );
});

test("an ended terminal drops its driver at once and its agreement after the grace", async () => {
  const worlds = await started();
  const { a, b, box } = worlds;
  await a.driving.commands.submit(take(SHELL));
  await a.driving.commands.submit(agree(AGENT));
  later(worlds);
  await a.observe([]);
  expect((await entries(box)).map((entry) => entry.terminal)).toEqual([AGENT]);
  later(worlds);
  await b.observe([]);
  later(worlds, SHARE_RUN_GRACE_MS);
  await b.observe([]);
  expect(await entries(box)).toEqual([]);
});

test("while the tasks cannot be read the agent's owner is unknown: not renewed, not sent", async () => {
  const worlds = await started();
  const { a, box } = worlds;
  await a.driving.commands.submit(take(AGENT, 0, BOTH));
  expect(refusal(a, AGENT)).toBeNull();
  box.text = "{nope";
  later(worlds);
  await a.observe(PANES);
  expect((await entries(box))[0]?.driver?.beat).toBe(0);
  expect(refusal(a, AGENT)).toContain("can't say what runs");
});

test("a malformed or oversized drivers file is unavailable, and nothing is sent", async () => {
  const worlds = await started();
  const { a, box } = worlds;
  await a.driving.commands.submit(take(SHELL));
  box.drivers = "{nope";
  later(worlds);
  const at = await a.observe(PANES);
  expect(at.state).toBe("unavailable");
  expect(at.reason).toContain("not JSON");
  later(worlds, DRIVE_HOLD_MS);
  expect(refusal(a, SHELL)).not.toBeNull();
  expect(await a.driving.commands.submit(take(AGENT))).toMatchObject({
    state: "failed",
  });
});

test("a reconnected container drops this World's locks and refuses older commands", async () => {
  const worlds = await started();
  const { a } = worlds;
  await a.driving.commands.submit(take(SHELL));
  a.reconnect();
  expect(
    await a.driving.commands.submit(plain("release", SHELL, 1)),
  ).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("reconnected"),
  });
  a.drivers.published([]);
  expect(a.drivers.holds.lease(BOX, SHELL)).toBeNull();
});

test("a terminal core does not show is never taken", async () => {
  const { a, box } = await started();
  const writes = box.writes;
  expect(await a.driving.commands.submit(take("term-gone"))).toMatchObject({
    state: "refused",
    detail: "That terminal is not running in the shared container.",
  });
  expect(box.writes).toBe(writes);
});

test("a full drivers file refuses one more terminal", async () => {
  const { a, box } = await started();
  box.drivers = JSON.stringify({
    version: 1,
    revision: 1,
    terminals: Array.from({ length: 64 }, (_, i) => ({
      terminal: `other-${i}`,
      revision: 1,
    })),
  });
  expect(await a.driving.commands.submit(take(SHELL))).toMatchObject({
    state: "refused",
    detail: "A share records at most 64 driven terminals.",
  });
});

test("the published value never carries the lease or its beat", async () => {
  const { a } = await started();
  await a.driving.commands.submit(take(SHELL));
  const published = a.driving.published([]);
  expect(shareDriversOf(published, BOX.connection_id)).toBeUndefined();
  expect(JSON.stringify(await a.observe(PANES))).not.toMatch(/lease|beat/);
});

test("the gate refuses until the share's drivers exist", () => {
  expect(
    new SharedInputGate().refusal({
      ...BOX,
      terminal: SHELL,
      kind: "typed",
      agent: false,
    }),
  ).toContain("can't say who drives");
});

test("commands are parsed strictly; another kind is left alone", () => {
  expect(
    parseShareDriverCommand({ entity: { kind: "share_task" } }),
  ).toBeNull();
  const good = take(SHELL);
  expect(parseShareDriverCommand(good)).toEqual(good);
  expect(parseShareDriverCommand(agree(AGENT))).toMatchObject({
    field: "agree",
    value: { to: DEV_B, scopes: ["drive:prompt"] },
  });
  for (const bad of [
    { ...good, id: "" },
    { ...good, expected: "" },
    { ...good, expected: "01" },
    { ...good, expected: "-1" },
    { ...good, value: { scopes: [] } },
    { ...good, value: "" },
    { ...good, field: "renew" },
    { ...good, entity: { ...good.entity, terminal: "" } },
    { ...good, entity: { ...good.entity, generation: "3" } },
    { ...agree(AGENT), value: { scopes: ["drive:prompt"] } },
  ])
    expect(() => parseShareDriverCommand(bad)).toThrow("not valid");
});

test("two takes that read the same digest: one is written, the other meets a conflict, reads again and is refused", async () => {
  // share-world R2-E3: both Worlds hold the same drivers file before either
  // writes, so only the writer's digest check keeps one driver.
  const worlds = await started();
  const { a, b, box } = worlds;
  const log = gateReads(box, shareDriversFile);
  const [fromA, fromB] = await Promise.all([
    a.driving.commands.submit(take(SHELL)),
    b.driving.commands.submit(take(SHELL)),
  ]);
  const [first, second] = log;
  expect(first).toMatchObject({ kind: "read" });
  expect(second).toEqual(first!);
  const writes = log.filter((each) => each.kind === "write");
  expect(writes.map((each) => each.expected)).toEqual([
    (first as { digest: string }).digest,
    (first as { digest: string }).digest,
  ]);
  expect(writes.map((each) => each.answer).sort()).toEqual([
    "conflict",
    "written",
  ]);
  expect(log.slice(log.indexOf(writes[1]!) + 1)).toContainEqual(
    expect.objectContaining({ kind: "read" }),
  );
  const states = [fromA.state, fromB.state];
  expect(states.sort()).toEqual(["refused", "stored"]);
  const winner = fromA.state === "stored" ? a : b;
  const loser = winner === a ? b : a;
  expect((await entries(box))[0]?.driver?.by).toEqual(winner.me);
  expect(refusal(winner, SHELL)).toBeNull();
  expect(refusal(loser, SHELL)).not.toBeNull();
});
