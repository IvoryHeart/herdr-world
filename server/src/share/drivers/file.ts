/**
 * The share's drivers file in its container (openspec share-world, D2, D9;
 * task 5.1): `/workspace/state/share/drivers.json`, the container's source of
 * record for who drives each terminal and what an agent's owner agreed to,
 * read and written with compare-and-swap (`../state-file.ts`). It is a file
 * of its own so that renewing a lock never conflicts with a task's change.
 */

import {
  emptyShareDriversFile,
  parseShareDriversFile,
  SHARE_DRIVER_LIMITS,
  type ShareDriversFile,
  serializeShareDriversFile,
} from "../../../../shared/shareDrivers";
import { type ShareFileVersion, shareStateFile } from "../state-file";

export type ShareDriversVersion = ShareFileVersion<ShareDriversFile>;

export const shareDriversFile = shareStateFile<ShareDriversFile>({
  name: "drivers",
  limit: SHARE_DRIVER_LIMITS.fileBytes,
  parse: parseShareDriversFile,
  serialize: serializeShareDriversFile,
  empty: emptyShareDriversFile,
});
