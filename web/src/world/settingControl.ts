/**
 * A Settings control's way to one of World's published settings ("Group
 * runtimes", "Container engine"). The Settings catalog loads apart from the
 * World views, so neither imports the replica: the World app hands over a
 * reader of the replica and its World command once per page
 * (world/worldCommands.ts), and the control holds no value of its own.
 */
export type SettingControlSource<Value> = {
  get(): Value;
  subscribe(listener: () => void): () => void;
  set(value: Value): void;
};

/** A control that shows `fallback` until the World app provides a source. */
export function settingControl<Value>(fallback: Value) {
  let source: SettingControlSource<Value> | null = null;
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of listeners) listener();
  };
  return {
    /** The World app's reader and command; the first one provided stays. */
    provide(next: SettingControlSource<Value>) {
      if (source) return;
      source = next;
      next.subscribe(notify);
      notify();
    },
    /** What the Settings control shows and does. */
    control: {
      get: (): Value => (source ? source.get() : fallback),
      set: (value: Value) => source?.set(value),
      subscribe(listener: () => void) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    },
  };
}
