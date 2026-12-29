import type { FeatureKernel } from "../contract";
import type { MemoryResident } from "../../../../shared/memoryReaders";
import { MemoryService } from "../../memory/service";

export function createRuntimeMemoryService(
  args: Pick<
    FeatureKernel,
    "connections" | "core" | "coreHostRuntime" | "clock"
  > &
    Partial<Pick<FeatureKernel, "projects">>,
  residents?: () => readonly MemoryResident[],
) {
  return new MemoryService({
    now: () => args.clock.now(),
    residents,
    projects: args.projects,
    lease(id) {
      if (args.connections().has(id))
        return args.connections().readyRuntimeLease(id);
      if (!args.core().has(id)) return null;
      const lease = args.core().readyRuntimeLease(id);
      if (!lease?.isCurrent()) return null;
      return {
        generation: lease.generation,
        isCurrent: () => lease.isCurrent(),
        runtime: args.coreHostRuntime(lease),
      };
    },
  });
}
