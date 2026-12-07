/**
 * Which connections are shared containers, their ready generation and their
 * core host, from World's herdr-core services: a share's tasks are read and
 * written only on that connection's own host and generation, never another.
 */

import type { CoreHost } from "../../herdr-core/host";
import type { ShareTasksHost } from "./file";

/** The part of World's herdr-core services (`CoreRpcServices`) used here. */
export type ShareCoreServices = () =>
  | {
      manager: {
        readyRuntimeLease(
          id: string,
        ): { generation: number; isCurrent(): boolean } | null;
      };
      host(connectionId: string): CoreHost | null;
      sharedHost(connectionId: string): boolean;
    }
  | null
  | undefined;

/** A shared container's connections, as the share's tasks reach them. */
export type ShareTaskHosts = {
  shared(connectionId: string): boolean;
  generation(connectionId: string): number | null;
  host(connectionId: string): ShareTasksHost | null;
};

/** See the module note. */
export function shareTaskHosts(core: ShareCoreServices): ShareTaskHosts {
  const shared = (id: string) => core()?.sharedHost(id) === true;
  return {
    shared,
    generation(id) {
      const lease = shared(id) ? core()?.manager.readyRuntimeLease(id) : null;
      return lease?.isCurrent() ? lease.generation : null;
    },
    host(id) {
      const host = shared(id) ? core()?.host(id) : null;
      const runInput = host?.runInput;
      return host && runInput ? { run: host.run, runInput } : null;
    },
  };
}
