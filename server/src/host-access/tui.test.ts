import { expect, test } from "bun:test";
import { tuiHostShell } from "./tui";
import { runBinaryProcessWithTimeout } from "../workspace/process";

test("TUI host commands preserve binary output when forwarding stdin", async () => {
  const shell = tuiHostShell(
    "fixture.example",
    false,
    (argv, timeoutMs, input) =>
      runBinaryProcessWithTimeout(["sh", "-c", argv.at(-1)!], timeoutMs, input),
  )!;
  const bytes = Buffer.from(Array.from({ length: 256 }, (_, byte) => byte));
  expect(await shell.exec(["cat"], 5000, bytes)).toEqual({
    code: 0,
    stdout: bytes,
    stderr: "",
  });
});
