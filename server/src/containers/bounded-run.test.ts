import { expect, test } from "bun:test";
import type { CopyProcess } from "../share/copy-process";
import {
  boundedEngineRun,
  runBounded,
  SHARE_OUTPUT_LIMIT_BYTES,
} from "./bounded-run";

test("output under the cap comes back as text, with the cap and input passed on", async () => {
  const seen: Parameters<CopyProcess>[] = [];
  const process: CopyProcess = async (argv, options) => {
    seen.push([argv, options]);
    return { code: 3, stdout: new TextEncoder().encode("héllo"), stderr: "e" };
  };
  expect(
    await runBounded(["tool", "a"], { timeoutMs: 50, input: "in" }, process),
  ).toEqual({ code: 3, stdout: "héllo", stderr: "e" });
  expect(await boundedEngineRun(process)(["tool"], 70)).toEqual({
    code: 3,
    stdout: "héllo",
    stderr: "e",
  });
  expect(seen).toEqual([
    [
      ["tool", "a"],
      {
        timeoutMs: 50,
        maxOutputBytes: SHARE_OUTPUT_LIMIT_BYTES,
        stdin: { text: "in" },
      },
    ],
    [["tool"], { timeoutMs: 70, maxOutputBytes: SHARE_OUTPUT_LIMIT_BYTES }],
  ]);
});

test("a process that never stops printing is killed at the cap and refused, not buffered", async () => {
  // `yes` prints until it is killed: the call can only return because the
  // port stopped it once the cap was passed.
  await expect(
    runBounded(["yes"], { timeoutMs: 60_000, maxOutputBytes: 4096 }),
  ).rejects.toThrow("yes printed more than 4096 bytes");
});

test("a refusal from the port reaches the caller unchanged", async () => {
  const process: CopyProcess = async () => {
    throw new Error("docker timed out after 50ms");
  };
  await expect(boundedEngineRun(process)(["docker"], 50)).rejects.toThrow(
    "docker timed out after 50ms",
  );
});
