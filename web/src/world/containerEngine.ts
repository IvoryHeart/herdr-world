import type { ContainerEngineId } from "../../../shared/containerEngine";

/**
 * The Settings control's way to World's published container engine
 * (share-world D13). Like "Group runtimes", the Settings catalog loads apart
 * from the World views, so the World app hands over a reader of the replica
 * and its World command (world/worldCommands.ts
 * `installContainerEngineControl`). It holds no value of its own.
 */
type ContainerEngineControl = {
  get(): ContainerEngineId | null;
  subscribe(listener: () => void): () => void;
  set(value: ContainerEngineId): void;
};

let control: ContainerEngineControl | null = null;
const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};

/** The World app's reader and command; installed once per page. */
export function provideContainerEngineControl(next: ContainerEngineControl) {
  if (control) return;
  control = next;
  next.subscribe(notify);
  notify();
}

/** What the Settings control shows and does. */
export const containerEngineControl = {
  get: (): ContainerEngineId | null => control?.get() ?? null,
  set: (value: ContainerEngineId) => control?.set(value),
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
