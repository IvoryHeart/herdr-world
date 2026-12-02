import { expect, test } from "bun:test";
import { coreHarnessNames, harnessName } from "./harness";
import inventory from "./testing/harness-inventory.json";
test("muse-code alias", () => expect(harnessName("muse-code")).toBe("muse"));

test("core catalog equals the raw TUI, desktop and World inventory union", () => {
  const names = [
    ...inventory.world_profiles,
    ...inventory.tui_detection,
    ...inventory.desktop_agents,
  ].map(harnessName);
  expect(names).not.toContain(null);
  expect(coreHarnessNames().sort()).toEqual(
    [...new Set(names.filter((name): name is string => name !== null))].sort(),
  );
});
