import { expect, test } from "bun:test";
import { parseRunOutcome } from "./shareRunReply";

test("a started run names its terminal; a note and a message are kept", () => {
  expect(
    parseRunOutcome({
      status: "started",
      terminal_id: "term-3",
      note: "No harness files were read.",
      created: { connection_id: "box" },
    }),
  ).toEqual({
    status: "started",
    terminalId: "term-3",
    note: "No harness files were read.",
  });
  expect(parseRunOutcome({ status: "failed", message: "No." })).toEqual({
    status: "failed",
    message: "No.",
  });
});

test("a reply of another shape is refused in one plain sentence", () => {
  for (const reply of [
    null,
    "started",
    [],
    {},
    { status: "done" },
    { status: "started", terminal_id: 3 },
    { status: "failed", message: {} },
  ])
    expect(() => parseRunOutcome(reply)).toThrow("not understood");
});
