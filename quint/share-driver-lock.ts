import assert from "node:assert/strict";
import {
  DRIVE_HOLD_MS,
  DRIVE_LAPSE_MS,
} from "../server/src/share/drivers/holds";
import { shareDriversFile } from "../server/src/share/drivers/file";
import { SHARE_FILE_WATCH_MS } from "../server/src/share/state-watch";
import { shareTasksFile } from "../server/src/share/tasks/file";
import {
  BOX,
  DEV_A,
  DEV_B,
  twoWorlds,
} from "../server/src/share/testing/worlds";

/**
 * Replay of the share-driver-lock scenarios (quint/share-driver-lock.qnt)
 * through the real pieces: two Worlds' driver commands, their watches (which
 * renew and release), the shared rules (shared/shareDriverRules.ts), the
 * input check and compare-and-swap writes, on one fake shared container that
 * answers the real file scripts. Person 1 is Dev A, whose agent runs are the
 * model's `start`; person 2 is Dev B. A tick is one watch interval.
 */

type Person = 1 | 2;
type Act = "take" | "renew" | "release" | "agree" | "withdraw";
type Step =
  | "tick"
  | "start"
  | { read: Person }
  | { write: Person; act: Act; refused?: true };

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
] as const;
export type ShareDriverScenario = (typeof shareDriverScenarios)[number];

const ticks = (count: number) =>
  Array.from({ length: count }, () => "tick" as const);
const taken = (by: Person): Step[] => [
  { read: by },
  { write: by, act: "take" },
];
const agreedAndTaken: Step[] = [
  "start",
  { read: 1 },
  { write: 1, act: "agree" },
  ...taken(2),
];

/** Each named run, step for step, with the writes the model refuses. */
const scenarios: Record<ShareDriverScenario, Step[]> = {
  shellTakenByAnyone: taken(2),
  secondDriverRefused: [
    ...taken(1),
    { read: 2 },
    { write: 2, act: "take", refused: true },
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
    { write: 2, act: "take", refused: true },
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
    { write: 2, act: "take", refused: true },
  ],
  takeRaceOneWins: [
    { read: 1 },
    { read: 2 },
    { write: 1, act: "take" },
    { write: 2, act: "take", refused: true },
  ],
  agentNeedsAgreement: [
    "start",
    { read: 2 },
    { write: 2, act: "take", refused: true },
  ],
  agreedAgentDriven: agreedAndTaken,
  withdrawnNotRenewed: [
    ...agreedAndTaken,
    "tick",
    { read: 1 },
    { write: 1, act: "withdraw" },
    { read: 2 },
    { write: 2, act: "renew", refused: true },
  ],
  nextRunNotAgreed: [
    ...agreedAndTaken,
    "tick",
    "start",
    { read: 2 },
    { write: 2, act: "renew", refused: true },
  ],
};

/**
 * Replay one scenario; each step's outcome and the model's safety property
 * (at most one World may send input, the file names it, another person's
 * agent only under its owner's agreement) hold after every step, or this
 * rejects naming `share-driver.<scenario>`.
 */
export async function replayShareDriver(scenario: ShareDriverScenario) {
  const label = `share-driver.${scenario}`;
  assert.equal(DRIVE_HOLD_MS, 3 * SHARE_FILE_WATCH_MS, `${label}: HOLD`);
  assert.equal(DRIVE_LAPSE_MS, 6 * SHARE_FILE_WATCH_MS, `${label}: LAPSE`);
  const { box, clock, a, b } = twoWorlds([TASK]);
  const worlds = { 1: a, 2: b } as const;
  const people = { 1: DEV_A, 2: DEV_B } as const;
  const shown: Record<Person, string> = { 1: "0", 2: "0" };
  let run = 0;
  const entry = async () =>
    (await shareDriversFile.read(box)).file.terminals.find(
      (each) => each.terminal === TERMINAL,
    );
  const panes = () => [
    run ? { terminal_id: TERMINAL, agent: "claude" } : TERMINAL,
  ];
  /** A World's watch reads both files; a driver's also renews or releases. */
  const observe = async (p: Person) => {
    const at = await worlds[p].observe(panes());
    const here = at.terminals.find((each) => each.terminal === TERMINAL);
    shown[p] = String(here?.revision ?? 0);
  };
  /** Dev A's next agent run starts in the terminal. */
  const start = async () => {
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
    assert.equal(update.status, "written", `${label}: start`);
  };
  /** True when the write landed, false when World refused it. */
  const write = async (p: Person, act: Act) => {
    const world = worlds[p];
    if (act === "renew") {
      const before = await entry();
      await observe(p);
      const after = await entry();
      return (
        after?.driver?.by.world === people[p].world &&
        after.driver.lease === before?.driver?.lease &&
        after.driver.beat !== before.driver.beat
      );
    }
    const result = await world.driving.commands.submit({
      id: `${scenario}-${clock.now}-${p}`,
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
    return result.state === "stored";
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
  assert.equal(created.state, "stored", `${label}: create`);
  for (const [index, step] of scenarios[scenario].entries()) {
    const at = `${label}: step ${index + 1}`;
    if (step === "tick") clock.now += SHARE_FILE_WATCH_MS;
    else if (step === "start") await start();
    else if ("read" in step) {
      // A driver's own read is one pass with its renewal: see `renew`.
      if (!worlds[step.read].drivers.holds.lease(BOX, TERMINAL))
        await observe(step.read);
    } else {
      const landed = await write(step.write, step.act);
      assert.equal(landed, !step.refused, `${at} ${step.act}`);
      const now = await entry();
      if (landed && (step.act === "take" || step.act === "renew") && run)
        assert(
          step.write === 1 || now?.agreement?.agent.startedAt === run,
          `${at}: drives an agent its owner did not agree to`,
        );
    }
    const driver = (await entry())?.driver;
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
