import { describe, test } from "bun:test";
import { scenarios, tuiCase } from "./remote.cases";

// GNU's and BSD's collision message; the other one runs in remote-tui-uutils.test.ts
// so each file stays inside the unit file budget.
describe("the Library on every route", () => {
  test.each(scenarios)(
    "a Herdr-TUI-only host: one plain quoted command per fact (%s, File exists)",
    (scenario) => tuiCase(scenario, "File exists"),
  );
});
