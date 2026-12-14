import * as lock from "./share-driver-lock";
import {
  runShareVerification,
  type ShareVerificationHarness,
} from "./share-verification";

/**
 * The share's driver lock (verification/contracts/share-driver-lock.md): the
 * model controls write over a newer file and let a lock lapse before its
 * holder stops; the production mutants take a terminal someone drives and
 * drive another person's agent without their agreement.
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
      },
    ],
    productionControls: [
      ["primary", "secondDriverRefused"],
      ["share-agent-agreement", "agentNeedsAgreement"],
    ],
    mismatch: (scenario) => `share-driver.${scenario}`,
    replay: lock.replayShareDriver,
    replayFrom: (bundle) => (bundle as typeof lock).replayShareDriver,
    sampling:
      "2 people, 1 terminal, 2 agent runs, 8 file revisions, time in watch intervals",
  });
