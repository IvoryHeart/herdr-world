import assert from "node:assert/strict";
import { shareDriversFile } from "../server/src/share/drivers/file";
import {
  DRIVE_HOLD_MS,
  DRIVE_LAPSE_MS,
} from "../server/src/share/drivers/holds";
import { SHARE_FILE_WATCH_MS } from "../server/src/share/state-watch";
import { shareTasksFile } from "../server/src/share/tasks/file";
import {
  BOX,
  DEV_A,
  DEV_B,
  twoWorlds,
  type WorldClock,
} from "../server/src/share/testing/worlds";

/**
 * Replay of the share-driver-lock scenarios (quint/share-driver-lock.qnt)
 * through the real pieces: two Worlds' driver commands, their watches (which
 * renew and release), the shared rules (shared/shareDriverRules.ts), the
 * input check and compare-and-swap writes, on one fake shared container that
 * answers the real file scripts. Person 1 is Dev A, whose agent runs are the
 * model's `start`; person 2 is Dev B. A tick is one watch interval. Each
 * World has its own wall and elapsed clock (`WorldClock`): a tick moves all
 * four, a jump moves one World's wall clock, and a doze moves both wall
 * clocks and only the other World's elapsed clock.
 */

type Person = 1 | 2;
type Act = "take" | "renew" | "release" | "agree" | "withdraw";
/**
 * How World answered a write the model refuses: its rules refused it
 * (`policy`), the view's revision was older than the file (`stale`), or every
 * compare-and-swap met a newer file (`conflict`). A transport failure is
 * never an expected answer.
 */
type Refusal = "policy" | "stale" | "conflict";
type Step =
  | "tick"
  | "start"
  | { read: Person }
  | {
      write: Person;
      act: Act;
      refused?: Refusal;
      /**
       * A refused renewal: the same watch pass gives the terminal up (the
       * model's release by that World), so the file names no driver.
       */
      released?: true;
    }
  | { jump: Person; by: number }
  | { doze: Person; for: number }
  /** Who may send input now, as the model's `expect` says. */
  | { sends: Person[] };

const TERMINAL = "term-1";
const TASK = "t-0a0a0a0a";
const SCOPES: ["drive:prompt", "drive:approve"] = [
  "drive:prompt",
  "drive:approve",
];

/** The model's named runs (`<name>Test` in the model). */
export const shareDriverScenarios = [
  "shellTakenByAnyone",
  "secondDriverRefused",
  "releasedThenTaken",
  "vanishedDriverLapses",
  "driverStopsBeforeLapse",
  "renewedNeverLapses",
  "takeRaceOneWins",
  "agentNeedsAgreement",
  "agreedAgentDriven",
  "withdrawnNotRenewed",
  "nextRunNotAgreed",
  "wallJumpNoTakeover",
  "driverWallJumpStops",
  "elapsedExpiryTaken",
  "sleptDriverWakesWithoutLock",
  "sleeperWaitsItsOwnTime",
  "sleeperTakesAfterItsOwnLapse",
] as const;
export type ShareDriverScenario = (typeof shareDriverScenarios)[number];

const ticks = (count: number) =>
  Array.from({ length: count }, () => "tick" as const);
const taken = (by: Person): Step[] => [
  { read: by },
  { write: by, act: "take" },
  { sends: [by] },
];
const agreedAndTaken: Step[] = [
  "start",
  { read: 1 },
  { write: 1, act: "agree" },
  ...taken(2),
];
const took = (by: Person, then: Person): Step[] => [
  ...taken(by),
  { read: then },
];

/** Each named run, step for step, with the writes the model refuses. */
const scenarios: Record<ShareDriverScenario, Step[]> = {
  shellTakenByAnyone: taken(2),
  secondDriverRefused: [
    ...taken(1),
    { read: 2 },
    { write: 2, act: "take", refused: "policy" },
  ],
  releasedThenTaken: [
    ...taken(1),
    { read: 1 },
    { write: 1, act: "release" },
    ...taken(2),
  ],
  vanishedDriverLapses: [...taken(1), { read: 2 }, ...ticks(6), ...taken(2)],
  driverStopsBeforeLapse: [
    ...taken(1),
    { read: 2 },
    ...ticks(3),
    { read: 2 },
    { write: 2, act: "take", refused: "policy" },
  ],
  renewedNeverLapses: [
    ...taken(1),
    { read: 2 },
    ...ticks(3),
    { read: 1 },
    { write: 1, act: "renew" },
    { read: 2 },
    ...ticks(3),
    { read: 2 },
    { write: 2, act: "take", refused: "policy" },
  ],
  takeRaceOneWins: [
    { read: 1 },
    { read: 2 },
    { write: 1, act: "take" },
    { write: 2, act: "take", refused: "stale" },
  ],
  agentNeedsAgreement: [
    "start",
    { read: 2 },
    { write: 2, act: "take", refused: "policy" },
  ],
  agreedAgentDriven: agreedAndTaken,
  withdrawnNotRenewed: [
    ...agreedAndTaken,
    "tick",
    { read: 1 },
    { write: 1, act: "withdraw" },
    { read: 2 },
    { write: 2, act: "renew", refused: "policy", released: true },
  ],
  nextRunNotAgreed: [
    ...agreedAndTaken,
    "tick",
    "start",
    { read: 2 },
    { write: 2, act: "renew", refused: "policy", released: true },
  ],
  wallJumpNoTakeover: [
    ...took(1, 2),
    { jump: 2, by: 6 },
    { read: 2 },
    { sends: [1] },
    { write: 2, act: "take", refused: "policy" },
  ],
  driverWallJumpStops: [...taken(1), { jump: 1, by: 6 }, { sends: [] }],
  elapsedExpiryTaken: [
    ...took(1, 2),
    ...ticks(3),
    { sends: [] },
    ...ticks(3),
    ...taken(2),
  ],
  sleptDriverWakesWithoutLock: [
    ...took(1, 2),
    { doze: 1, for: 6 },
    ...taken(2),
    { jump: 1, by: -6 },
    { sends: [2] },
  ],
  sleeperWaitsItsOwnTime: [
    ...took(1, 2),
    { doze: 2, for: 6 },
    { sends: [] },
    { read: 2 },
    { write: 2, act: "take", refused: "policy" },
  ],
  sleeperTakesAfterItsOwnLapse: [
    ...took(1, 2),
    { doze: 2, for: 6 },
    ...ticks(6),
    ...taken(2),
  ],
};

/** How World answered a write, from its command result. */
function answered(result: { state: string; detail?: string }) {
  if (result.state === "stored") return "stored";
  if (result.state === "failed") return "failed";
  if (result.detail?.includes("kept changing")) return "conflict";
  if (result.detail?.includes("changed since you looked")) return "stale";
  return "policy";
}

/**
 * Replay one scenario. Setup failures name `share-driver.<scenario> setup`;
 * a step that departs from the model names `share-driver.<scenario>: step N`
 * and what departed: the write's answer (stored, or which refusal), the
 * driver the file names (tracked from the scenario's own outcomes), who may
 * send input, a driver holding input the file does not name, two drivers, or
 * another person's agent driven without agreement.
 */
export async function replayShareDriver(scenario: ShareDriverScenario) {
  const label = `share-driver.${scenario}`;
  const setup = `${label} setup`;
  assert.equal(DRIVE_HOLD_MS, 3 * SHARE_FILE_WATCH_MS, `${setup}: HOLD`);
  assert.equal(DRIVE_LAPSE_MS, 6 * SHARE_FILE_WATCH_MS, `${setup}: LAPSE`);
  const clockB: WorldClock = { now: 1_000, elapsed: 1_000 };
  const { box, clock, a, b } = twoWorlds([TASK], clockB);
  clock.elapsed = 1_000;
  const clocks = { 1: clock, 2: clockB } as const;
  const worlds = { 1: a, 2: b } as const;
  const people = { 1: DEV_A, 2: DEV_B } as const;
  const shown: Record<Person, string> = { 1: "0", 2: "0" };
  let run = 0;
  /** The driver the file must name, from the scenario's outcomes alone. */
  let expected: Person | 0 = 0;
  const entry = async () =>
    (await shareDriversFile.read(box)).file.terminals.find(
      (each) => each.terminal === TERMINAL,
    );
  const panes = () => [
    run ? { terminal_id: TERMINAL, agent: "claude" } : TERMINAL,
  ];
  /** Real time passes: `n` watch intervals on each awake computer. */
  const pass = (n: number, asleep?: Person) => {
    for (const p of [1, 2] as const) {
      clocks[p].now += n * SHARE_FILE_WATCH_MS;
      if (p !== asleep) clocks[p].elapsed! += n * SHARE_FILE_WATCH_MS;
    }
  };
  /** A World's watch reads both files; a driver's also renews or releases. */
  const observe = async (p: Person) => {
    const at = await worlds[p].observe(panes());
    const here = at.terminals.find((each) => each.terminal === TERMINAL);
    shown[p] = String(here?.revision ?? 0);
  };
  /** Dev A's next agent run starts in the terminal. */
  const start = async (at: string) => {
    run += 1;
    const update = await shareTasksFile.update(box, (file) => ({
      file: {
        ...file,
        tasks: file.tasks.map((task) => ({
          ...task,
          run: { by: DEV_A, help: false, terminal: TERMINAL, startedAt: run },
        })),
      },
      result: null,
    }));
    assert.equal(update.status, "written", `${at}: start`);
  };
  /** How World answered the write. */
  const write = async (p: Person, act: Act, id: string) => {
    const world = worlds[p];
    if (act === "renew") {
      const before = await entry();
      await observe(p);
      const after = await entry();
      return after?.driver?.by.world === people[p].world &&
        after.driver.lease === before?.driver?.lease &&
        after.driver.beat !== before.driver.beat
        ? "stored"
        : "policy";
    }
    const result = await world.driving.commands.submit({
      id,
      entity: { kind: "share_driver", ...BOX, terminal: TERMINAL },
      expected: shown[p],
      ...(act === "take"
        ? { field: act, value: { scopes: SCOPES } }
        : act === "agree"
          ? { field: act, value: { to: DEV_B, scopes: SCOPES } }
          : { field: act, value: "" }),
    });
    if (result.state === "stored")
      shown[p] = String((await entry())?.revision ?? 0);
    return answered(result);
  };
  const maySend = (p: Person) =>
    worlds[p].gate.refusal({
      ...BOX,
      terminal: TERMINAL,
      kind: "typed",
      agent: run > 0,
    }) === null;
  const created = await a.commands.submit({
    id: `${scenario}-create`,
    entity: { kind: "share_tasks", ...BOX },
    field: "create",
    expected: "",
    value: { title: "Fix it", body: "", repository: "checkout-api" },
  });
  assert.equal(created.state, "stored", `${setup}: create`);
  for (const [index, step] of scenarios[scenario].entries()) {
    const at = `${label}: step ${index + 1}`;
    if (step === "tick") pass(1);
    else if (step === "start") await start(at);
    else if ("jump" in step)
      clocks[step.jump].now += step.by * SHARE_FILE_WATCH_MS;
    else if ("doze" in step) pass(step.for, step.doze);
    else if ("sends" in step)
      assert.deepEqual(
        ([1, 2] as const).filter(maySend),
        step.sends,
        `${at}: who may send input`,
      );
    else if ("read" in step) {
      // A driver's own read is one pass with its renewal: see `renew`.
      if (!worlds[step.read].drivers.holds.lease(BOX, TERMINAL))
        await observe(step.read);
    } else {
      const got = await write(
        step.write,
        step.act,
        `${scenario}-${index}-${step.write}`,
      );
      const want = step.refused ?? "stored";
      assert.equal(got, want, `${at}: ${step.act} answered ${got}`);
      if ("released" in step) expected = 0;
      if (got === "stored") {
        if (step.act === "take") expected = step.write;
        if (step.act === "release") expected = 0;
        if (step.act === "take" || step.act === "renew") {
          assert(maySend(step.write), `${at}: ${step.act} gave no input`);
          if (run)
            assert(
              step.write === 1 ||
                (await entry())?.agreement?.agent.startedAt === run,
              `${at}: drives an agent its owner did not agree to`,
            );
        }
      }
    }
    const driver = (await entry())?.driver;
    assert.equal(
      driver?.by.world ?? null,
      expected ? people[expected].world : null,
      `${at}: the file names the wrong driver`,
    );
    assert(!(maySend(1) && maySend(2)), `${at}: two drivers`);
    for (const p of [1, 2] as const)
      if (maySend(p))
        assert.equal(
          driver?.by.world,
          people[p].world,
          `${at}: the file does not name the driver`,
        );
  }
  return {
    driver: (await entry())?.driver?.by ?? null,
    maySend: ([1, 2] as const).filter(maySend),
  };
}
