import * as ownership from "./share-task-ownership";
import {
  runShareVerification,
  type ShareVerificationHarness,
} from "./share-verification";

/**
 * Share task ownership (verification/contracts/share-task-ownership.md): the
 * model controls write over a newer file and release an unbound claim
 * without evidence; the production mutants accept while a run is going,
 * claim a second run, and answer an accept as stored without changing the
 * owner.
 */
export const runShareTaskVerification = (h: ShareVerificationHarness) =>
  runShareVerification(h, {
    name: "share-task-ownership",
    scenarios: ownership.shareTaskScenarios,
    maxSteps: 30,
    modelControls: [
      {
        name: "cas",
        guard: "pure val CAS = true",
        broken: "pure val CAS = false",
      },
      {
        name: "evidence",
        guard: "pure val EVIDENCE = true",
        broken: "pure val EVIDENCE = false",
      },
    ],
    productionControls: [
      ["primary", "acceptRefusedWhileRunning", 9],
      ["share-one-run", "secondClaimRefused", 6],
      ["share-false-accept", "handoverOnlyWhenAccepted", 4],
    ],
    mismatch: (scenario) => `share-task.${scenario}`,
    replay: ownership.replayShareTask,
    replayFrom: (bundle) => (bundle as typeof ownership).replayShareTask,
    sampling:
      "2 people, 1 task, 8 file revisions, one launch attempt per person with its terminal, outcome and a lagging core snapshot",
  });
