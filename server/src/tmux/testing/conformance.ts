import type {
  AdapterDefinition,
  AdapterPage,
  AdapterRow,
} from "../../adapters/types";
import type { ConformanceFixture } from "../../adapters/testing/conformance";
import { tmuxAdapter } from "../adapter";

export function tmuxFixture(): ConformanceFixture {
  let rows: AdapterRow[] = [],
    epoch = "server-1",
    complete = true,
    calls = 0;
  let before = async () => {};
  let transform = (page: AdapterPage) => page;
  const listeners = new Set<() => void>();
  const context = {
    async list() {
      calls++;
      await before();
      return transform({ rows, epoch, complete });
    },
    watch(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  return {
    definition: tmuxAdapter as AdapterDefinition<unknown>,
    context,
    kind: "pane",
    row: (id, evidence = "process-1") => ({
      kind: "pane",
      payload: { pane_id: id, occupant_id: evidence, label: "Example" },
    }),
    set(next, options = {}) {
      rows = next;
      epoch = options.epoch ?? epoch;
      complete = options.complete ?? true;
    },
    emit: () => {
      for (const listener of listeners) listener();
    },
    calls: () => calls,
    watches: () => listeners.size,
    hold: () => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      before = () => held;
      return release;
    },
    corrupt: (change) => {
      transform = change;
    },
  };
}
