import type { RuntimeEventInvalidation } from "../connections/types";
import type { WorldRuntimeStatus } from "./runtime-registry";

/** Per-connection read fences and subscription recovery; never runtime ownership. */
export class HostInvalidations {
  private readonly epochs = new Map<string, number>();
  private readonly activities = new Map<string, number>();
  private readonly subscriptions = new Map<
    string,
    { generation: number; acknowledged: boolean }
  >();

  epoch(id: string) {
    return this.epochs.get(id) ?? 0;
  }
  activity(id: string) {
    return this.activities.get(id) ?? 0;
  }

  invalidate(
    id: string,
    kind: RuntimeEventInvalidation | undefined,
    status?: WorldRuntimeStatus,
  ) {
    const versions = kind === "activity" ? this.activities : this.epochs;
    versions.set(id, (versions.get(id) ?? 0) + 1);
    if (status && kind === "subscription-closed") {
      this.subscriptions.set(id, {
        generation: status.generation,
        acknowledged: false,
      });
    } else if (status && kind === "subscription-ready") {
      const recovery = this.recovery(status);
      if (recovery) recovery.acknowledged = true;
    }
  }

  /** Closure needs a new ACK and then a read admitted through the epoch fence. */
  recovery(status: WorldRuntimeStatus) {
    const recovery = this.subscriptions.get(status.id);
    return recovery?.generation === status.generation ? recovery : undefined;
  }

  observed(status: WorldRuntimeStatus) {
    if (this.recovery(status)) this.subscriptions.delete(status.id);
  }

  prune(statuses: readonly WorldRuntimeStatus[]) {
    const generations = new Map(
      statuses.map(({ id, generation }) => [id, generation]),
    );
    for (const versions of [this.epochs, this.activities])
      for (const id of versions.keys())
        if (!generations.has(id)) versions.delete(id);
    for (const [id, recovery] of this.subscriptions)
      if (generations.get(id) !== recovery.generation)
        this.subscriptions.delete(id);
  }
}
