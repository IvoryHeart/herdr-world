import { expect, test } from "bun:test";
import {
  lostRequestError,
  runtimeRetired,
  type Pending,
} from "./bridgePending";
import { UncertainRequestError } from "./uncertainRequest";

const pending = (over: Partial<Pending>): Pending => ({
  resolve: () => {},
  reject: () => {},
  timer: null,
  connectionId: null,
  clientGeneration: 1,
  serverRuntimeGeneration: null,
  transportEpoch: 1,
  legacyActiveLease: false,
  method: "world.create",
  runtimeLease: undefined,
  acceptsChunks: false,
  acceptsChunkAdmission: false,
  ...over,
});

test("a global World write for one runtime retires with that runtime's generation", () => {
  const owned = pending({ owner: { connectionId: "alpha", generation: 2 } });
  expect(runtimeRetired(owned, new Map([["alpha", 2]]))).toBe(false);
  expect(runtimeRetired(owned, new Map([["alpha", 3]]))).toBe(true);
  expect(runtimeRetired(owned, new Map())).toBe(true);
  // A plain global request belongs to no runtime and never retires.
  expect(runtimeRetired(pending({}), new Map())).toBe(false);
  const scoped = pending({ connectionId: "alpha", serverRuntimeGeneration: 2 });
  expect(runtimeRetired(scoped, new Map([["alpha", 2]]))).toBe(false);
  expect(runtimeRetired(scoped, new Map([["alpha", 1]]))).toBe(true);
});

test("a lost request that may have written on a runtime is uncertain", () => {
  const owner = { connectionId: "alpha", generation: 2 };
  expect(
    lostRequestError(
      { connectionId: null, owner, method: "world.create" },
      "x",
    ),
  ).toBeInstanceOf(UncertainRequestError);
  expect(
    lostRequestError({ connectionId: "alpha", method: "tab.create" }, "x"),
  ).toBeInstanceOf(UncertainRequestError);
  const plain = lostRequestError(
    { connectionId: null, method: "world.list" },
    "x",
  );
  expect(plain).not.toBeInstanceOf(UncertainRequestError);
  expect(plain.message).toBe("x");
});
