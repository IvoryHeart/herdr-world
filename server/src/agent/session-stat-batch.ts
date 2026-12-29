import { posix } from "node:path";
import type { HostFileInfo } from "../host-access/stat";

/** One queue per runtime file reader. No completion survives the batch. */
export function sessionStatBatch(
  stat: (paths: string[]) => Promise<Map<string, HostFileInfo>>,
) {
  let queue = new Map<string, Promise<HostFileInfo | undefined>>();
  let flush: Promise<Map<string, HostFileInfo>> | undefined;
  return (path: string) => {
    const existing = queue.get(path);
    if (existing) return existing;
    flush ??= Promise.resolve().then(() => {
      const paths = [...queue.keys()];
      queue = new Map();
      flush = undefined;
      return stat(paths);
    });
    const result = flush.then((entries) => entries.get(posix.normalize(path)));
    queue.set(path, result);
    return result;
  };
}
