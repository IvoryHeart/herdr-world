import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { mutateImplementation } from "./implementationMutation";
import * as ownership from "./share-task-ownership";
import { replayShareTask, shareTaskScenarios } from "./share-task-ownership";
import { expectKilledAt } from "./share-verification";

/** Who owns the task and who runs it when each scenario ends. */
const ends: Record<
  (typeof shareTaskScenarios)[number],
  { owner: string; run: string | null }
> = {
  handoverOnlyWhenAccepted: { owner: "Dev B", run: null },
  acceptRefusedWhileRunning: { owner: "Dev A", run: "Dev A" },
  acceptAfterRunEnds: { owner: "Dev B", run: null },
  staleAcceptRefused: { owner: "Dev A", run: "Dev A" },
  helpRecordedAsHelp: { owner: "Dev A", run: "Dev B" },
  helperWithoutHelpRefused: { owner: "Dev A", run: null },
  secondClaimRefused: { owner: "Dev A", run: "Dev A" },
  notOfferedCannotAccept: { owner: "Dev A", run: null },
  pendingLaunchKeepsClaim: { owner: "Dev A", run: "Dev A" },
  pendingLaunchRefusesSecondClaim: { owner: "Dev A", run: "Dev A" },
  lateTerminalBound: { owner: "Dev A", run: "Dev A" },
  uncertainLaunchKeepsClaim: { owner: "Dev A", run: "Dev A" },
  uncertainLaunchRefusesAccept: { owner: "Dev A", run: "Dev A" },
  stoppedLaunchReleased: { owner: "Dev B", run: null },
  failedLaunchReleased: { owner: "Dev A", run: null },
};

for (const scenario of shareTaskScenarios)
  test(`share task ownership: ${scenario} replays through two Worlds' real commands, run claims, launch settlement and watches`, async () => {
    const result = await replayShareTask(scenario);
    expect({
      owner: result.owner.name,
      run: result.run?.by.name ?? null,
    }).toEqual(ends[scenario]);
  });

/** Replay `scenario` with one production fault, from its own bundle. */
async function mutant(
  fault: Parameters<typeof mutateImplementation>[1],
  scenario: (typeof shareTaskScenarios)[number],
) {
  const output = await mkdtemp(join(tmpdir(), "share-task-mutant-"));
  try {
    const path = await mutateImplementation("share-task-ownership", fault, {
      root: resolve(import.meta.dir, ".."),
      output,
    });
    const bundle = (await import(path)) as typeof ownership;
    return () => bundle.replayShareTask(scenario);
  } finally {
    await rm(output, { recursive: true, force: true });
  }
}

test("share task ownership: an accept that answers stored without changing the owner fails at the accept's owner check", async () => {
  const replay = await mutant("share-false-accept", "handoverOnlyWhenAccepted");
  await expectKilledAt(
    "share-false-accept",
    replay,
    "share-task.handoverOnlyWhenAccepted: step 4:",
  );
  await expect(replay()).rejects.toThrow(
    "share-task.handoverOnlyWhenAccepted: step 4: owner",
  );
});
