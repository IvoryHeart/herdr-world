import { describe, test } from "bun:test";
import { join } from "node:path";
import { localMemoryFiles } from "./files";
import { libraryCases } from "./library.cases";
import { coreCase, hostFolder, messages, scenarios } from "./remote.cases";

// Herdr-TUI-only hosts run in `remote-tui-gnu.test.ts` and
// `remote-tui-uutils.test.ts`: their spawn route is the slowest.
describe("the Library on every route", () => {
  test("this computer, through Bun", async () => {
    const host = hostFolder();
    await libraryCases(
      localMemoryFiles({ environment: { HOME: join(host.root, "home") } }),
      host,
    );
  });

  test.each(
    scenarios.flatMap((scenario) =>
      messages.map((message) => [scenario, message] as const),
    ),
  )(
    "a herdr-core host: file.read, file.write and argv machine.exec (%s, %s)",
    coreCase,
  );
});
