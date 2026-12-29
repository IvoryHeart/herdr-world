import { describe, test } from "bun:test";
import { scenarios, tuiCase } from "./remote.cases";

// uutils' collision message; the other one runs in remote-tui-gnu.test.ts
// so each file stays inside the unit file budget.
describe("the Library on every route", () => {
  test.each(scenarios)(
    "a Herdr-TUI-only host: one plain quoted command per fact (%s, Already exists)",
    (scenario) => tuiCase(scenario, "Already exists"),
  );
});
