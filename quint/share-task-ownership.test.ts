import { expect, test } from "bun:test";
import { replayShareTask, shareTaskScenarios } from "./share-task-ownership";

for (const scenario of shareTaskScenarios)
  test(`share task ownership: ${scenario} replays through two Worlds' real commands, runs and compare-and-swap writes`, async () => {
    const result = await replayShareTask(scenario);
    expect(result.owner.world).toMatch(
      /^[ab]1b2c3d4e5f60718$|^a1b2c3d4e5f60718$/,
    );
  });

test("share task ownership: a handover lands with the person it was offered to, and help is recorded as help", async () => {
  expect((await replayShareTask("handoverOnlyWhenAccepted")).owner.name).toBe(
    "Dev B",
  );
  expect((await replayShareTask("acceptAfterRunEnds")).owner.name).toBe(
    "Dev B",
  );
  expect((await replayShareTask("helpRecordedAsHelp")).run).toMatchObject({
    by: { name: "Dev B" },
    help: true,
  });
  expect((await replayShareTask("acceptRefusedWhileRunning")).owner.name).toBe(
    "Dev A",
  );
});
