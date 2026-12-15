import type { WorldShareContainers } from "../../../../shared/shareContainers";
import type {
  PublishedShare,
  PublishedShareInvite,
} from "../../../../shared/shareGrants";
import type { PublishedDirectNet } from "../../../../shared/shareNet";
import type { WorldShareTasks } from "../../../../shared/shareTasks";

/** What the browser replica holds of the shared containers, when there are any. */
export type ShareReplica = {
  /** Each shared container's tasks and this World's person (shared/shareTasks.ts). */
  shareTasks?: WorldShareTasks;
  /**
   * Who drives each shared container's terminals, as it arrived: a shared
   * host's own view reads it with `parseWorldShareDrivers`, so World's
   * startup does not load that parser.
   */
  shareDrivers?: unknown;
  /** Each share with another person (shared/shareGrants.ts). */
  shares?: PublishedShare[];
  /** How many older revoked shares World keeps outside `shares`. */
  sharesOlderRevoked?: number;
  /** Where an invitation can go now, as World's service decided it. */
  shareInvite?: PublishedShareInvite;
  /** The shared containers on this computer's engines and the image build (shared/shareContainers.ts). */
  shareContainers?: WorldShareContainers;
  /** The direct-connection library's status (shared/shareNet.ts). */
  shareNet?: PublishedDirectNet;
};
