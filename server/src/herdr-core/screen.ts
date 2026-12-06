import type { ReadyRuntimeLease } from "../connections/manager";
import { CoreOperationFence } from "./fence";
import type { CoreConnectionRuntime } from "./runtime";

/** Admits a screen read of `address` under `lease` and runs it fenced. */
export function readCoreScreen(
  lease: ReadyRuntimeLease<CoreConnectionRuntime>,
  address: string,
): Promise<Record<string, unknown>> {
  try {
    return lease.runtime.readScreen(CoreOperationFence.admit(lease, address));
  } catch (error) {
    return Promise.reject(error);
  }
}
