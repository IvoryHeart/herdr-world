import * as ownership from "./share-task-ownership";
import {
  runShareVerification,
  type ShareVerificationHarness,
} from "./share-verification";

/**
 * Share task ownership (verification/contracts/share-task-ownership.md): the
 * model control writes over a newer file; the production mutants accept
 * while a run is going and claim a second run.
 */
export const runShareTaskVerification = (h: ShareVerificationHarness) =>
  runShareVerification(h, {
    name: "share-task-ownership",
    scenarios: ownership.shareTaskScenarios,
    maxSteps: 20,
    modelControls: [
      {
        name: "cas",
        guard: "pure val CAS = true",
        broken: "pure val CAS = false",
      },
    ],
    productionControls: [
      ["primary", "acceptRefusedWhileRunning"],
      ["share-one-run", "secondClaimRefused"],
    ],
    mismatch: (scenario) => `share-task.${scenario}`,
    replay: ownership.replayShareTask,
    replayFrom: (bundle) => (bundle as typeof ownership).replayShareTask,
    sampling: "2 people, 1 task, 8 file revisions, live run processes",
  });
