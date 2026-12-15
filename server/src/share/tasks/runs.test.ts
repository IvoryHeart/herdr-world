import { expect, test } from "bun:test";
import { applyShareTaskAction } from "../../../../shared/shareTaskRules";
import {
  parseShareTasksFile,
  serializeShareTasksFile,
} from "../../../../shared/shareTasks";
import { SharedRunRefused } from "../run-env";
import { gateReads } from "../testing/container";
import { BOX, DEV_A, DEV_B, twoWorlds } from "../testing/worlds";
import { shareTasksFile } from "./file";
import { claimShareTaskRun, settleShareTaskRun } from "./runs";

/** Dev A's task t-aaaa1111, with Dev B as a helper. */
async function sharedTask() {
  const worlds = twoWorlds(["t-aaaa1111"]);
  const { a, b } = worlds;
  await a.commands.submit({
    id: "c1",
    entity: { kind: "share_tasks", ...BOX },
    field: "create",
    expected: "",
    value: {
      title: "Fix the login form",
      body: "",
      repository: "checkout-api",
    },
  });
  await b.commands.submit({
    id: "c2",
    entity: { kind: "share_task", ...BOX, task_id: "t-aaaa1111" },
    field: "help",
    expected: "0",
    value: "",
  });
  return worlds;
}

const runOf = async (box: Parameters<typeof shareTasksFile.read>[0]) =>
  (await shareTasksFile.read(box)).file.tasks[0]?.run;

test("the owner's run starts in the task's worktree and records its terminal", async () => {
  const { a, box } = await sharedTask();
  const claim = await a.runs.claim(BOX, "t-aaaa1111", false);
  expect(claim.cwd).toBe("/workspace/tasks/t-aaaa1111");
  expect(await runOf(box)).toEqual({
    by: DEV_A,
    help: false,
    startedAt: 1_000,
    claim: expect.stringMatching(/^[a-z0-9]{16}$/),
  });
  await claim.started("share-box:7");
  expect((await runOf(box))?.terminal).toBe("share-box:7");
  expect(a.ledger.get().changes.at(-1)).toMatchObject({
    command: "share.task.run",
    actor: { person: DEV_A },
    summary: "Dev A ran “Fix the login form”",
  });
});

test("a non-owner is refused; a helper runs only as help, and it is recorded as help", async () => {
  const { b, box } = await sharedTask();
  await expect(b.runs.claim(BOX, "t-aaaa1111", false)).rejects.toThrow(
    "Choose to help to start a run on this task.",
  );
  const claim = await b.runs.claim(BOX, "t-aaaa1111", true);
  expect(await runOf(box)).toMatchObject({ by: DEV_B, help: true });
  await claim.started("share-box:8");
  expect(b.ledger.get().changes.at(-1)?.summary).toBe(
    "Dev B helped on “Fix the login form”",
  );
});

test("a second run on the same task is refused: two accounts never run one task at once", async () => {
  const { a, b } = await sharedTask();
  await a.runs.claim(BOX, "t-aaaa1111", false);
  await expect(b.runs.claim(BOX, "t-aaaa1111", true)).rejects.toThrow(
    "Dev A is running this task; one run at a time.",
  );
  await expect(a.runs.claim(BOX, "t-aaaa1111", false)).rejects.toBeInstanceOf(
    SharedRunRefused,
  );
});

test("two Worlds claiming at once: compare-and-swap lets exactly one run", async () => {
  const { a, box } = await sharedTask();
  // Dev B's World claims between Dev A's read and Dev A's write.
  box.beforeWrite = () => {
    const file = parseShareTasksFile(box.text!);
    const outcome = applyShareTaskAction(file.tasks[0]!, DEV_B, {
      kind: "claim_run",
      help: true,
      at: 999,
      claim: "devbclaim0",
    });
    if (!("task" in outcome) || !outcome.task) throw new Error("no claim");
    box.text = serializeShareTasksFile({
      ...file,
      revision: file.revision + 1,
      tasks: [outcome.task],
    });
  };
  await expect(a.runs.claim(BOX, "t-aaaa1111", false)).rejects.toThrow(
    "Dev B is running this task; one run at a time.",
  );
  expect(await runOf(box)).toMatchObject({ by: DEV_B, help: true });
});

test("a failed start gives the claim back; an unknown task or host is refused", async () => {
  const { a, box } = await sharedTask();
  const claim = await a.runs.claim(BOX, "t-aaaa1111", false);
  await settleShareTaskRun(claim, { status: "failed", message: "no claude" });
  expect(await runOf(box)).toBeUndefined();
  expect(a.ledger.get().changes.at(-1)?.summary).toBe(
    "Dev A did not start a run on “Fix the login form”: no claude",
  );
  await expect(a.runs.claim(BOX, "t-zzzz9999", false)).rejects.toThrow(
    "That task no longer exists.",
  );
  await expect(a.runs.claim(BOX, "../x", false)).rejects.toThrow(
    "Name a task of this share",
  );
  await expect(
    a.runs.claim({ ...BOX, generation: 1 }, "t-aaaa1111", false),
  ).rejects.toThrow("only in its shared container");
  // A launch elsewhere that names a task is refused; one naming none is not bound.
  await expect(
    claimShareTaskRun(a, {
      sharedHost: false,
      at: BOX,
      taskId: "t-aaaa1111",
      help: false,
    }),
  ).rejects.toThrow("only in its shared container");
  expect(
    await claimShareTaskRun(a, {
      sharedHost: true,
      at: BOX,
      taskId: undefined,
      help: false,
    }),
  ).toBeNull();
});

test("an uncertain start keeps its claim for the watch to settle", async () => {
  const { a, box } = await sharedTask();
  const claim = await a.runs.claim(BOX, "t-aaaa1111", false);
  await settleShareTaskRun(claim, { status: "uncertain", message: "maybe" });
  expect(await runOf(box)).toMatchObject({ by: DEV_A });
  await settleShareTaskRun(null, { status: "failed" });
});

test("two claims that read the same digest: one is written, the other meets a conflict, reads again and is refused", async () => {
  // share-world R2-E3: both production callers hold the same version before
  // either writes, so only the writer's digest check can keep one run.
  const { a, b, box } = await sharedTask();
  const log = gateReads(box, shareTasksFile);
  const outcomes = await Promise.allSettled([
    a.runs.claim(BOX, "t-aaaa1111", false),
    b.runs.claim(BOX, "t-aaaa1111", true),
  ]);
  const [first, second] = log;
  expect(first).toMatchObject({ kind: "read" });
  expect(second).toEqual(first!);
  const writes = log.filter((each) => each.kind === "write");
  expect(writes.map((each) => each.expected)).toEqual([
    (first as { digest: string }).digest,
    (first as { digest: string }).digest,
  ]);
  expect(writes.map((each) => each.answer).sort()).toEqual([
    "conflict",
    "written",
  ]);
  // The loser read the file again after its conflict.
  expect(log.slice(log.indexOf(writes[1]!) + 1)).toContainEqual(
    expect.objectContaining({ kind: "read" }),
  );
  const won = outcomes.findIndex((each) => each.status === "fulfilled");
  const lost = outcomes[1 - won];
  expect(lost).toMatchObject({
    status: "rejected",
    reason: expect.objectContaining({
      message: expect.stringContaining("one run at a time"),
    }),
  });
  expect((await runOf(box))?.by).toEqual(won === 0 ? DEV_A : DEV_B);
});

test("a late bind or end of an old claim never touches a new claim made at the same time", async () => {
  const { a, b, box } = await sharedTask();
  const old = await a.runs.claim(BOX, "t-aaaa1111", false);
  await settleShareTaskRun(old, { status: "failed", message: "no claude" });
  // Dev B claims on the same clock reading, and so does Dev A again.
  const theirs = await b.runs.claim(BOX, "t-aaaa1111", true);
  const taken = await runOf(box);
  expect(taken).toMatchObject({ by: DEV_B, startedAt: 1_000 });
  await old.started("share-box:9");
  await old.failed("a late reply");
  await a.observe(["share-box:9"]);
  expect(await runOf(box)).toEqual(taken);
  await settleShareTaskRun(theirs, { status: "failed", message: "x" });
  const mine = await a.runs.claim(BOX, "t-aaaa1111", false);
  const again = await runOf(box);
  expect(again).toMatchObject({ by: DEV_A, startedAt: 1_000 });
  expect(again?.claim).not.toBe(taken?.claim);
  await old.started("share-box:9");
  await old.failed("a late reply");
  await a.observe(["share-box:9"]);
  expect(await runOf(box)).toEqual(again);
  // The claim's own start still binds it.
  await mine.started("share-box:10");
  expect((await runOf(box))?.terminal).toBe("share-box:10");
});

test("a start whose terminal may still run keeps its claim, bound to that terminal", async () => {
  const { a, b, box } = await sharedTask();
  const claim = await a.runs.claim(BOX, "t-aaaa1111", false);
  await settleShareTaskRun(claim, {
    status: "uncertain",
    message: "core did not confirm the agent ended",
    held_terminal: "share-box:11",
  });
  expect(await runOf(box)).toMatchObject({
    by: DEV_A,
    terminal: "share-box:11",
  });
  // Nobody else starts in the task's worktree meanwhile.
  await expect(b.runs.claim(BOX, "t-aaaa1111", true)).rejects.toThrow(
    "Dev A is running this task",
  );
});
