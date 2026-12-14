import { expect, test } from "bun:test";
import { replayShareDriver, shareDriverScenarios } from "./share-driver-lock";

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
};

for (const scenario of shareDriverScenarios)
  test(`share driver lock: ${scenario} replays through two Worlds' real commands, watches and input check`, async () => {
    expect((await replayShareDriver(scenario)).maySend).toEqual(ends[scenario]);
  });
