import { expect, test } from "bun:test";
import type { ApartmentResident } from "../../../../shared/apartments";
import { parseWorldArgs, runWorldCommand } from "../../cli/world";
import { createTestCli } from "../../cli/test-context";
import { listedResident } from "./cli";

const resident: ApartmentResident = {
  id: "r1",
  name: "Maple",
  harness: "claude",
  cwd: "/private/folder",
  room: "garden",
  tab: "t1",
  connection_id: "alpha",
  connection_label: "Studio",
  runtime: "herdr",
  terminal_id: "term-1",
  first_seen_at: 0,
  moved_out_at: 60_000,
  move_out: "ended",
  summary: "Planted the oak",
  last_report: "private report",
  links: [],
  session_id: "private-session",
  appearance: null,
};

test("apartments shows a resident without its report, session and folder", () => {
  const listed = listedResident(resident);
  expect(listed).toMatchObject({ name: "Maple", room: "garden", look: null });
  expect(JSON.stringify(listed)).not.toContain("private");
  // Found in a host's history: its terminal is named after the session.
  const found = { ...resident, terminal_id: "session:private-session" };
  expect(JSON.stringify(listedResident(found))).not.toContain("private");
});

test("apartments pages with --offset and says how to read on", async () => {
  expect(
    parseWorldArgs("apartments", ["--search", "oak", "--offset", "200"]),
  ).toMatchObject({
    command: "apartments",
    params: { text: "oak", offset: 200 },
  });
  expect(() => parseWorldArgs("apartments", ["--offset", "-1"])).toThrow();
  const cli = createTestCli();
  try {
    await runWorldCommand(
      "apartments",
      [],
      cli.context,
      async () => ({
        ok: true,
        result: {
          counts: {
            total: 3,
            today: 1,
            yesterday: 0,
            away: 0,
            harnesses: [
              { harness: "claude", total: 3, today: 1, yesterday: 0 },
            ],
          },
          found: 3,
          offset: 0,
          residents: [listedResident(resident)],
        },
      }),
      true,
    );
    const text = cli.output.join("\n");
    expect(text).toContain("3 living here: Claude Code 3");
    expect(text).toContain(
      "Maple (garden), 1970-01-01T00:01Z: Planted the oak",
    );
    expect(text).toContain("2 more: herdr-world apartments --offset 1");
  } finally {
    cli.cleanup();
  }
});
