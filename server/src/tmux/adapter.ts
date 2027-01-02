import { Type } from "typebox";
import type { AdapterDefinition, AdapterPage } from "../adapters/types";

/** Native translation supplies one bounded page; events invalidate, never mutate it. */
export type TmuxObservation = {
  list(): Promise<AdapterPage>;
  watch?(invalidate: () => void): () => void;
};
export const tmuxAdapter: AdapterDefinition<TmuxObservation> = {
  descriptor: {
    kind: "tmux",
    version: 1,
    capabilities: {
      completeListings: true,
      events: true,
      getById: false,
      sourceRevisions: false,
    },
    kinds: {
      pane: {
        payload: Type.Object({
          pane_id: Type.String({ minLength: 1, maxLength: 512 }),
          occupant_id: Type.Optional(Type.String()),
          label: Type.Optional(Type.String()),
        }),
        keyField: "pane_id",
        continuityFields: ["occupant_id"],
        terminal: true,
      },
    },
    verbs: {
      "pane.list": {
        input: Type.Object({}),
        output: Type.Unknown(),
        recovery: "read",
      },
    },
    configuration: Type.Object({}, { additionalProperties: false }),
    limits: {
      concurrency: 1,
      requestsPerPage: 1,
      pageSize: 2048,
      pages: 1,
      requestsPerSecond: 64,
      entities: 2048,
      bytes: 2 * 1024 * 1024,
    },
  },
  open(context) {
    return {
      list: async ({ cursor }) => {
        if (cursor !== undefined)
          throw new Error("tmux lists are not paginated");
        return context.list();
      },
      dispatch: async () => {
        throw new Error("Watching only");
      },
      watch: context.watch,
    };
  },
};
