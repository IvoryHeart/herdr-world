import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { mutateImplementation } from "./implementationMutation";
import * as lock from "./share-driver-lock";
import { replayShareDriver, shareDriverScenarios } from "./share-driver-lock";
import { expectKilledAt } from "./share-verification";

/** Who may send input when each scenario ends. */
const ends: Record<(typeof shareDriverScenarios)[number], (1 | 2)[]> = {
  shellTakenByAnyone: [2],
  secondDriverRefused: [1],
  releasedThenTaken: [2],
  vanishedDriverLapses: [2],
  driverStopsBeforeLapse: [],
  renewedNeverLapses: [],
  takeRaceOneWins: [1],
  agentNeedsAgreement: [],
  agreedAgentDriven: [2],
  withdrawnNotRenewed: [],
  nextRunNotAgreed: [],
  wallJumpNoTakeover: [1],
  driverWallJumpStops: [],
  elapsedExpiryTaken: [2],
  sleptDriverWakesWithoutLock: [2],
  sleeperWaitsItsOwnTime: [],
  sleeperTakesAfterItsOwnLapse: [2],
};

for (const scenario of shareDriverScenarios)
  test(`share driver lock: ${scenario} replays through two Worlds' real commands, watches and input check on their own clocks`, async () => {
    expect((await replayShareDriver(scenario)).maySend).toEqual(ends[scenario]);
  });

/** Replay `scenario` with one production fault, from its own bundle. */
async function mutant(
  fault: Parameters<typeof mutateImplementation>[1],
  scenario: (typeof shareDriverScenarios)[number],
) {
  const output = await mkdtemp(join(tmpdir(), "share-driver-mutant-"));
  try {
    const path = await mutateImplementation("share-driver-lock", fault, {
      root: resolve(import.meta.dir, ".."),
      output,
    });
    const bundle = (await import(path)) as typeof lock;
    return () => bundle.replayShareDriver(scenario);
  } finally {
    await rm(output, { recursive: true, force: true });
  }
}

test("share driver lock: an input check that refuses everything fails where a landed take must give input", async () => {
  const replay = await mutant("share-input-refused", "shellTakenByAnyone");
  await expectKilledAt(
    "share-input-refused",
    replay,
    "share-driver.shellTakenByAnyone: step 2:",
  );
  await expect(replay()).rejects.toThrow(
    "share-driver.shellTakenByAnyone: step 2: take gave no input",
  );
});
