import { expect, test } from "bun:test";
import { runVerificationMetadata } from "./verification-process";
import { checkerProcess } from "./testing/verification-process.fixture";

const unixTest = process.platform === "win32" ? test.skip : test;

unixTest(
  "cold metadata startup can exceed five seconds and retain its identity",
  async () => {
    const probe = checkerProcess();
    const running = runVerificationMetadata(
      ["synthetic-metadata"],
      {},
      probe.ports,
    );
    probe.clock.advance(5500);
    expect(probe.signals).toEqual([]);
    probe.output("synthetic-node-version\n");
    probe.error("synthetic-java-version\n");
    probe.finish(0);
    const result = await running;
    expect(result.stdout.trim()).toBe("synthetic-node-version");
    expect(result.stderr.trim()).toBe("synthetic-java-version");
    expect(result.elapsedMs).toBe(5500);
    expect(probe.clock.pending).toBe(0);

    const stalled = checkerProcess();
    const timed = runVerificationMetadata(
      ["synthetic-metadata"],
      { graceMs: 10 },
      stalled.ports,
    );
    void timed.catch(() => {});
    stalled.clock.advance(29_999);
    expect(stalled.signals).toEqual([]);
    stalled.clock.advance(1);
    expect(stalled.signals).toEqual(["SIGTERM"]);
    stalled.clock.advance(10);
    await expect(timed).rejects.toMatchObject({
      message: expect.stringContaining("Verification metadata command"),
      cause: expect.objectContaining({ reason: "timeout" }),
    });
    expect(stalled.signals).toEqual(["SIGTERM", "SIGKILL"]);
    expect(stalled.clock.pending).toBe(0);
  },
  15000,
);

unixTest(
  "unsuccessful metadata reports the exact probe and refuses evidence",
  async () => {
    await expect(
      runVerificationMetadata([
        process.execPath,
        "-e",
        'console.error("synthetic refusal"); process.exit(7)',
      ]),
    ).rejects.toMatchObject({
      message: expect.stringContaining(
        `Verification metadata command ${process.execPath} -e`,
      ),
      cause: expect.objectContaining({ message: "exit 7: synthetic refusal" }),
    });
  },
);

unixTest("metadata cancellation remains a labelled failure", async () => {
  const controller = new AbortController();
  await expect(
    runVerificationMetadata(
      [
        process.execPath,
        "-e",
        'console.log("ready"); setInterval(()=>{},1000)',
      ],
      {
        signal: controller.signal,
        onOutput: () => controller.abort(),
      },
    ),
  ).rejects.toMatchObject({
    message: expect.stringContaining("Verification metadata command"),
    cause: expect.objectContaining({ reason: "aborted" }),
  });
});
