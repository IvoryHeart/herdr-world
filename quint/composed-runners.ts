import { runAgentIdentityVerification } from "./agent-identity-verification";
import { runMoveVerification } from "./agent-move-verification";
import { runTapLockVerification } from "./claude-tap-lock-verification";
import { runRegistryVerification } from "./connection-registry-verification";
import { runSeenVerification } from "./herdr-core-seen";
import { runIdeLifecycleVerification } from "./ide-lifecycle-verification";
import { runShareDriverVerification } from "./share-driver-lock-verification";
import { runShareTaskVerification } from "./share-task-ownership-verification";
import { runWritePathVerification } from "./world-write-path-verification";

/**
 * The composed cases' dedicated runners, by model. Each takes the shared
 * harness from quint/run.ts and returns its evidence record.
 */
export const composedRunners = {
  "claude-tap-lock": runTapLockVerification,
  "connection-registry": runRegistryVerification,
  "herdr-core-seen": runSeenVerification,
  "ide-lifecycle": runIdeLifecycleVerification,
  "agent-move": runMoveVerification,
  "world-write-path": runWritePathVerification,
  "agent-identity": runAgentIdentityVerification,
  "share-task-ownership": runShareTaskVerification,
  "share-driver-lock": runShareDriverVerification,
} as const;
