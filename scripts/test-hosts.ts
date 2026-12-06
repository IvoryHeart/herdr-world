/** Build the two interpreter-free hosts; World and the tests stay on the runner. */
import { createHash, randomUUID } from "node:crypto";
import {
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runtimeHostSuites } from "./test-hosts/suites";
import {
  VERIFIED_HERDR_SHA256,
  herdrReleaseUrl,
} from "../server/src/herdr/release";

const runId = randomUUID();
process.env.HERDR_LIVE_HOST_RUN = runId;
const root = await mkdtemp(join(tmpdir(), "world-host-images-"));
async function run(argv: string[]) {
  const proc = Bun.spawn(argv, { stdout: "inherit", stderr: "inherit" });
  const code = await proc.exited;
  if (code !== 0) throw new Error(`${argv[0]} failed (${code})`);
}
async function download(url: string, sha256: string, path: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok)
    throw new Error(`Runtime download failed (${response.status})`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== sha256)
    throw new Error("Runtime checksum mismatch");
  await writeFile(path, bytes);
}
try {
  for (const runtime of ["herdr-core", "herdr"]) {
    const dir = join(root, runtime);
    await mkdir(dir);
    if (runtime === "herdr-core") {
      await download(
        "https://releases.herdr.dev/core/0.1.23/herdr-core-linux-x86_64.tar.gz",
        "c2779a183d8dae5183e08a3492b7fcb24e95d5da26386428365a884a9c02066d",
        join(dir, "runtime.tar.gz"),
      );
      await run([
        "tar",
        "-xzf",
        join(dir, "runtime.tar.gz"),
        "-C",
        dir,
        "herdr-core",
      ]);
      await copyFile(join(dir, "herdr-core"), join(dir, "runtime"));
    } else
      await download(
        herdrReleaseUrl("linux-x86_64"),
        VERIFIED_HERDR_SHA256["linux-x86_64"],
        join(dir, "runtime"),
      );
    await chmod(join(dir, "runtime"), 0o755);
    await copyFile("scripts/test-hosts/Dockerfile", join(dir, "Dockerfile"));
    await run([
      "docker",
      "build",
      "--build-arg",
      `RUNTIME=${runtime}`,
      "--tag",
      `world-test-host:${runtime}`,
      dir,
    ]);
  }
  if (!process.argv.includes("--build-only"))
    await run([
      process.execPath,
      "scripts/run-tests.ts",
      "--live",
      ...runtimeHostSuites,
    ]);
} finally {
  // A test deadline can stop its finally block; remove only this run's hosts.
  const list = Bun.spawn(
    [
      "docker",
      "ps",
      "--all",
      "--quiet",
      "--filter",
      `label=world-host-run=${runId}`,
    ],
    { stdout: "pipe", stderr: "ignore" },
  );
  const ids = (await new Response(list.stdout).text())
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  await list.exited;
  if (ids.length) await run(["docker", "rm", "--force", ...ids]);
  await rm(root, { recursive: true, force: true });
}
