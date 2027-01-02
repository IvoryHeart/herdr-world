import { expect, test } from "bun:test";
import { runtimeKindBranches } from "./check-runtime-kinds";

test("runtime-name branching is refused in new service and browser consumers", () => {
  for (const path of [
    "server/src/world/new.ts",
    "web/src/world/new.ts",
    "shared/new.ts",
  ]) {
    for (const name of ["herdr", "herdr-core", "tmux"])
      expect(
        runtimeKindBranches(path, `if (host.runtime === "${name}") open();`),
      ).toEqual([1]);
    expect(
      runtimeKindBranches(path, 'if (provider.kind === "tmux") open();'),
    ).toEqual([1]);
    expect(
      runtimeKindBranches(path, 'const yes = host?.runtime !== "herdr-core";'),
    ).toEqual([1]);
    expect(
      runtimeKindBranches(
        path,
        'if (runtimeHas(host.runtime, "screen")) open();',
      ),
    ).toEqual([]);
  }
});
test("native schemas, adapters, tests and descriptive labels retain their names", () => {
  expect(
    runtimeKindBranches(
      "server/src/tmux/runtime.ts",
      'if (runtime === "tmux") native();',
    ),
  ).toEqual([]);
  expect(
    runtimeKindBranches(
      "server/src/connections/profiles.ts",
      'if (value.runtime === "herdr-core") decode();',
    ),
  ).toEqual([]);
  expect(
    runtimeKindBranches(
      "shared/label.ts",
      'const label = host.runtime === "herdr-core" ? "herdr-core" : "Herdr";',
    ),
  ).toEqual([]);
  expect(
    runtimeKindBranches(
      "web/src/world/new.test.ts",
      'if (host.runtime === "tmux") expect();',
    ),
  ).toEqual([]);
});
