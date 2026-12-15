import * as lock from "./share-driver-lock";
import {
  runShareVerification,
  type ShareVerificationHarness,
} from "./share-verification";

/**
 * The share's driver lock (verification/contracts/share-driver-lock.md): the
 * model controls write over a newer file, let a lock lapse before its holder
 * stops, measure every wait on wall time alone, and hold on elapsed time
 * alone; the production mutants take a terminal someone drives, drive
 * another person's agent without their agreement, and refuse every input.
 * Each control seed is one whose bounded simulation finds the
 * counterexample.
 */
export const runShareDriverVerification = (h: ShareVerificationHarness) =>
  runShareVerification(h, {
    name: "share-driver-lock",
    scenarios: lock.shareDriverScenarios,
    maxSteps: 30,
    modelControls: [
      {
        name: "cas",
        guard: "pure val CAS = true",
        broken: "pure val CAS = false",
      },
      {
        name: "lapse",
        guard: "pure val LAPSE = 6",
        broken: "pure val LAPSE = 2",
        seed: 1,
      },
      {
        name: "elapsed",
        guard: "pure val ELAPSED = true",
        broken: "pure val ELAPSED = false",
        seed: 3,
      },
      {
        name: "wall",
        guard: "pure val WALL = true",
        broken: "pure val WALL = false",
      },
    ],
    productionControls: [
      ["primary", "secondDriverRefused", 5],
      ["share-agent-agreement", "agentNeedsAgreement", 3],
      ["share-input-refused", "shellTakenByAnyone", 2],
    ],
    mismatch: (scenario) => `share-driver.${scenario}`,
    replay: lock.replayShareDriver,
    replayFrom: (bundle) => (bundle as typeof lock).replayShareDriver,
    sampling:
      "2 people, 1 terminal, 2 agent runs, 8 file revisions, a wall and an elapsed clock per World with jumps and sleeps, time in watch intervals",
  });
