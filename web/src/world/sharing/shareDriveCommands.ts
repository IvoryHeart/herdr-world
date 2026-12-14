import type { DriveScope } from "../../../../shared/shareDrivers";
import type { Person } from "../../../../shared/shareTasks";
import { worldRuntimeStore } from "../runtimeStore";
import {
  bridgeShareCall,
  type ShareCall,
  sendShareCommand,
} from "./shareCommand";
import type { ShareDrive } from "./shareDriveModel";
import { holdShareDriverPending } from "./shareDriverPending";
import { type PublishedShares, pendingKey } from "./sharePending";

/** What a driver change is, as `world.command` names it. */
type ShareDriveField = "take" | "release" | "agree" | "withdraw";

/** The words shown while a change waits for World's publication. */
const PENDING_WORDS: Record<ShareDriveField, string> = {
  take: "Taking…",
  release: "Releasing…",
  agree: "Agreeing…",
  withdraw: "Withdrawing…",
};

/** The key a terminal's change is pending under. */
export const driveKey = (drive: Pick<ShareDrive, "at">) =>
  pendingKey(drive.at.connection_id, drive.at.terminal);

/**
 * Sends one driver command and answers why it did not go through, or null.
 * The command names the container, generation and terminal and the revision
 * of the entry the view showed; World refuses a container that reconnected
 * and an entry that changed since, in its own sentence.
 */
function send(
  call: ShareCall,
  source: PublishedShares,
  drive: ShareDrive,
  field: ShareDriveField,
  value: unknown,
): Promise<string | null> {
  return sendShareCommand(
    call,
    holdShareDriverPending(driveKey(drive), PENDING_WORDS[field], source),
    {
      entity: { kind: "share_driver", ...drive.at },
      field,
      expected: String(drive.revision),
      value,
    },
  );
}

/** The share driver changes, over one `call`. @internal Tests inject the call. */
export function shareDriveCommandsOver(
  call: ShareCall,
  source: PublishedShares = worldRuntimeStore,
) {
  return {
    /** This World's person drives the terminal, for these scopes. */
    take: (drive: ShareDrive, scopes: DriveScope[]) =>
      send(call, source, drive, "take", { scopes }),
    /** They stop driving it. */
    release: (drive: ShareDrive) => send(call, source, drive, "release", ""),
    /** An agent's owner lets one person drive that run of it. */
    agree: (drive: ShareDrive, to: Person, scopes: DriveScope[]) =>
      send(call, source, drive, "agree", { to, scopes }),
    /** The owner takes the agreement back. */
    withdraw: (drive: ShareDrive) => send(call, source, drive, "withdraw", ""),
  };
}

export const shareDriveCommands = shareDriveCommandsOver(bridgeShareCall);
export type ShareDriveCommands = ReturnType<typeof shareDriveCommandsOver>;
