import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CopyProcessTimeout, spawnCopyProcess } from "./copy-process";

let dir = "";
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "copy-process-test-"));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

test("a file and a text reach standard input byte for byte, and the exit code is kept", async () => {
  const file = join(dir, "in.bin");
  const bytes = new Uint8Array([0, 1, 2, 255, 10]);
  await writeFile(file, bytes);
  const fromFile = await spawnCopyProcess(["cat"], {
    timeoutMs: 10_000,
    stdin: { file },
  });
  expect(fromFile).toEqual({ code: 0, stdout: bytes, stderr: "" });
  const fromText = await spawnCopyProcess(["cat"], {
    timeoutMs: 10_000,
    stdin: { text: "oid\n" },
  });
  expect(new TextDecoder().decode(fromText.stdout)).toBe("oid\n");
  const failed = await spawnCopyProcess(["cat", join(dir, "absent")], {
    timeoutMs: 10_000,
  });
  expect(failed.code).not.toBe(0);
});

test("output past its bound and a process past its timeout are stopped", async () => {
  const file = join(dir, "big.txt");
  await writeFile(file, "x".repeat(4096));
  await expect(
    spawnCopyProcess(["cat"], {
      timeoutMs: 10_000,
      stdin: { file },
      maxOutputBytes: 1024,
    }),
  ).rejects.toThrow("printed more than 1024 bytes");
  // `tail -f` never ends on its own; only the timeout stops it.
  await expect(
    spawnCopyProcess(["tail", "-f", "/dev/null"], { timeoutMs: 200 }),
  ).rejects.toBeInstanceOf(CopyProcessTimeout);
});

test("output asked into a file goes there, bounded, and never over an existing file", async () => {
  const input = join(dir, "in.bin");
  const bytes = new Uint8Array([7, 0, 9, 10]);
  await writeFile(input, bytes);
  const out = join(dir, "out.bin");
  const result = await spawnCopyProcess(["cat"], {
    timeoutMs: 10_000,
    stdin: { file: input },
    stdout: { file: out },
  });
  expect(result).toEqual({ code: 0, stdout: new Uint8Array(), stderr: "" });
  expect(new Uint8Array(await readFile(out))).toEqual(bytes);
  // The file must be new: an existing one is refused before anything runs.
  await expect(
    spawnCopyProcess(["cat"], {
      timeoutMs: 10_000,
      stdin: { file: input },
      stdout: { file: out },
    }),
  ).rejects.toThrow();
  await writeFile(input, "y".repeat(4096));
  await expect(
    spawnCopyProcess(["cat"], {
      timeoutMs: 10_000,
      stdin: { file: input },
      stdout: { file: join(dir, "big.out") },
      maxOutputBytes: 1024,
    }),
  ).rejects.toThrow("printed more than 1024 bytes");
  expect((await readFile(join(dir, "big.out"))).byteLength).toBeLessThanOrEqual(
    1024,
  );
});
