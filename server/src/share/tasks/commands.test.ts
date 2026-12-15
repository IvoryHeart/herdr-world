import { expect, test } from "bun:test";
import { SHARE_FILE_WATCH_MS } from "../state-watch";
import { fakeContainer } from "../testing/container";
import { BOX, DEV_A, DEV_B, twoWorlds } from "../testing/worlds";
import { parseShareTaskCommand, type ShareTaskCommand } from "./commands";
import { shareTasksFile } from "./file";

let next = 0;
const id = () => `cmd-${(next += 1)}`;

const create = (repository = "checkout-api"): ShareTaskCommand => ({
  id: id(),
  entity: { kind: "share_tasks", ...BOX },
  field: "create",
  expected: "",
  value: { title: "Fix the login form", body: "See the issue.", repository },
});

const on = (
  field: "accept" | "decline" | "withdraw" | "help" | "remove",
  expected: number,
  task = "t-aaaa1111",
): ShareTaskCommand => ({
  id: id(),
  entity: { kind: "share_task", ...BOX, task_id: task },
  field,
  expected: String(expected),
  value: "",
});

const offer = (expected: number, to = DEV_B): ShareTaskCommand => ({
  id: id(),
  entity: { kind: "share_task", ...BOX, task_id: "t-aaaa1111" },
  field: "offer",
  expected: String(expected),
  value: to,
});

/** A World reads the file again, as its watch does, before its view acts. */
async function looksAgain(world: ReturnType<typeof twoWorlds>["a"]) {
  world.clock.now += SHARE_FILE_WATCH_MS;
  world.look();
  world.watch.reconcile();
  await world.scheduler.fire();
}

const tasksOf = async (box: Parameters<typeof shareTasksFile.read>[0]) =>
  (await shareTasksFile.read(box)).file.tasks;

test("create makes the task's branch and worktree, and this World owns it", async () => {
  const { a, box } = twoWorlds(["t-aaaa1111"]);
  const result = await a.commands.submit(create());
  expect(result).toMatchObject({ state: "stored", task_id: "t-aaaa1111" });
  expect(box.worktrees.get("t-aaaa1111")).toEqual({
    branch: "share/t-aaaa1111",
    repository: "checkout-api",
  });
  const [task] = await tasksOf(box);
  expect(task).toMatchObject({
    title: "Fix the login form",
    body: "See the issue.",
    owner: DEV_A,
    branch: "share/t-aaaa1111",
    worktree: "/workspace/tasks/t-aaaa1111",
    helpers: [],
    revision: 0,
  });
  // The write is World's observation, published at once.
  expect(a.look().hosts[0]).toMatchObject({ state: "ready", revision: 1 });
  expect(a.published()).toBe(1);
  // History names the person and the World, recorded once and settled.
  const [change] = a.ledger.get().changes;
  expect(change).toMatchObject({
    command: "share.task.create",
    actor: { label: "Dev A (World a1b2c3)", person: DEV_A },
    summary: "Dev A created “Fix the login form” on branch share/t-aaaa1111",
  });
});

test("create is refused without the repository, and takes back a worktree it made", async () => {
  const { a, box } = twoWorlds(["t-aaaa1111", "t-bbbb2222"]);
  const missing = await a.commands.submit(create("other-repo"));
  expect(missing).toMatchObject({ state: "failed" });
  expect(missing.detail).toContain("no repository other-repo");
  expect(await tasksOf(box)).toEqual([]);
  // The file refuses the write: the new worktree is taken back.
  box.failWrite = 2;
  const broken = await a.commands.submit(create());
  expect(broken.state).toBe("failed");
  expect(box.worktrees.size).toBe(0);
  expect(a.ledger.get().changes.at(-1)?.summary).toContain("did not create");
});

test("a write that landed but did not answer keeps the worktree of the task it recorded", async () => {
  const { a, box } = twoWorlds(["t-aaaa1111"]);
  box.loseWriteAnswer = true;
  const result = await a.commands.submit(create());
  // The file holds the task, so create stored it and kept its worktree.
  expect(result).toMatchObject({ state: "stored", task_id: "t-aaaa1111" });
  expect((await tasksOf(box)).map((task) => task.id)).toEqual(["t-aaaa1111"]);
  expect(box.worktrees.has("t-aaaa1111")).toBe(true);
  expect(a.ledger.get().changes.at(-1)?.summary).toContain(
    "Dev A created “Fix the login form”",
  );
});

test("a write that did not answer and a file that can't be read again keep the worktree", async () => {
  const { a, box } = twoWorlds(["t-aaaa1111"]);
  box.loseWriteAnswer = true;
  // The write lands, then the container stops answering reads.
  box.beforeWrite = () => {
    box.failWith = 75;
  };
  const result = await a.commands.submit(create());
  expect(result.state).toBe("failed");
  expect(result.detail).toContain("did not confirm the write");
  expect(box.worktrees.has("t-aaaa1111")).toBe(true);
  expect(a.logs.join("\n")).toContain("worktree was kept");
});

test("handover: offer, then only the offered World accepts", async () => {
  const { a, b, box } = twoWorlds(["t-aaaa1111"]);
  await a.commands.submit(create());
  expect(await b.commands.submit(offer(0, DEV_A))).toMatchObject({
    state: "refused",
    detail: "Only the task's owner can hand it over.",
  });
  expect(await a.commands.submit(offer(0))).toMatchObject({ state: "stored" });
  expect((await tasksOf(box))[0]?.offer?.to).toEqual(DEV_B);
  // Dev A cannot accept an offer made to Dev B.
  expect(await a.commands.submit(on("accept", 1))).toMatchObject({
    state: "refused",
    detail: "This task was not offered to you.",
  });
  expect(await b.commands.submit(on("accept", 1))).toMatchObject({
    state: "stored",
  });
  const [task] = await tasksOf(box);
  expect(task?.owner).toEqual(DEV_B);
  expect(b.ledger.get().changes.at(-1)).toMatchObject({
    command: "share.task.accept",
    summary: "Dev B took over “t-aaaa1111”",
  });
});

test("accept is refused while a run is going", async () => {
  const { a, b, clock } = twoWorlds(["t-aaaa1111"]);
  await a.commands.submit(create());
  await a.commands.submit(offer(0));
  const claim = await a.runs.claim(BOX, "t-aaaa1111", false);
  await claim.started("share-box:4");
  clock.now += 1;
  expect(await b.commands.submit(on("accept", 3))).toMatchObject({
    state: "refused",
    detail: "The current run must finish or be stopped first.",
  });
  expect(await a.commands.submit(on("remove", 3))).toMatchObject({
    state: "refused",
    detail: "The current run must finish or be stopped first.",
  });
});

test("a stale shown revision, a gone task and a reconnected container are refused unrecorded", async () => {
  const { a, b } = twoWorlds(["t-aaaa1111"]);
  await a.commands.submit(create());
  await a.commands.submit(offer(0));
  const changes = a.ledger.get().changes.length;
  // Dev A's World holds revision 1 now; a view showing revision 0 is stale.
  expect(await a.commands.submit(on("withdraw", 0))).toMatchObject({
    state: "refused",
    detail: "This task changed since you looked; look again.",
  });
  // Dev B never read the list: the re-read in the write still catches it.
  expect(await b.commands.submit(on("decline", 0))).toMatchObject({
    state: "refused",
    detail: "This task changed since you looked; look again.",
  });
  expect(await a.commands.submit(on("help", 1, "t-zzzz9999"))).toMatchObject({
    state: "refused",
    detail: "That task no longer exists.",
  });
  a.reconnect();
  expect(await a.commands.submit(on("withdraw", 1))).toMatchObject({
    state: "refused",
    detail: "This shared container reconnected since; look again.",
  });
  expect(a.ledger.get().changes.length).toBe(changes);
});

test("decline, withdraw, help and remove", async () => {
  const { a, b, box } = twoWorlds(["t-aaaa1111"]);
  await a.commands.submit(create());
  await a.commands.submit(offer(0));
  expect(await b.commands.submit(on("decline", 1))).toMatchObject({
    state: "stored",
  });
  await looksAgain(a);
  await a.commands.submit(offer(2));
  expect(await a.commands.submit(on("withdraw", 3))).toMatchObject({
    state: "stored",
  });
  expect((await tasksOf(box))[0]?.offer).toBeUndefined();
  await looksAgain(b);
  expect(await b.commands.submit(on("help", 4))).toMatchObject({
    state: "stored",
  });
  expect((await tasksOf(box))[0]?.helpers).toEqual([DEV_B]);
  expect(await b.commands.submit(on("remove", 5))).toMatchObject({
    state: "refused",
    detail: "Only the task's owner can remove it.",
  });
  await looksAgain(a);
  expect(await a.commands.submit(on("remove", 5))).toMatchObject({
    state: "stored",
  });
  expect(await tasksOf(box)).toEqual([]);
  // Work leaves through git: the branch and worktree stay.
  expect(box.worktrees.has("t-aaaa1111")).toBe(true);
});

test("a world.command for a share's tasks parses; anything else is refused or not ours", () => {
  expect(parseShareTaskCommand({ entity: { kind: "room" } })).toBeNull();
  const command = create();
  expect(parseShareTaskCommand(command)).toEqual(command);
  const parsed = parseShareTaskCommand({
    id: "c1",
    entity: { kind: "share_tasks", ...BOX },
    field: "create",
    expected: "",
    value: { title: "  Ship it  ", repository: "checkout-api" },
  });
  expect(parsed?.value).toEqual({
    title: "Ship it",
    body: "",
    repository: "checkout-api",
  });
  for (const bad of [
    { ...create(), value: { title: "x", body: "", repository: "../etc" } },
    { ...create(), value: { title: "x", body: "", repository: "home" } },
    { ...create(), value: { title: "", body: "", repository: "checkout-api" } },
    { ...create(), id: "" },
    { ...create(), entity: { kind: "share_tasks", connection_id: "x" } },
    { ...offer(0), value: { name: "nobody" } },
    { ...on("accept", 0), expected: "zero" },
    { ...on("accept", 0), field: "own" },
    {
      ...on("accept", 0),
      entity: { kind: "share_task", ...BOX, task_id: "x" },
    },
  ])
    expect(() => parseShareTaskCommand(bad)).toThrow("not valid");
});

test("a container made again after a command was admitted gets none of its writes, nor does the old one", async () => {
  const { a, box } = twoWorlds(["t-aaaa1111", "t-bbbb2222"]);
  await a.commands.submit(create());
  const writes = box.writes;
  for (const command of [create(), offer(0)]) {
    const gate = Promise.withResolvers<void>();
    a.hold.person = gate.promise;
    const pending = a.commands.submit(command);
    // Admitted on the old generation; the box is replaced before dispatch.
    const replacement = fakeContainer({ repositories: ["checkout-api"] });
    a.replace(replacement);
    gate.resolve();
    expect(await pending).toMatchObject({
      state: "refused",
      detail: "This shared container reconnected since; look again.",
    });
    expect(replacement.writes).toBe(0);
    expect(replacement.worktrees.size).toBe(0);
    expect(replacement.text).toBeNull();
    a.hold.person = null;
  }
  expect(box.writes).toBe(writes);
  expect(box.worktrees.size).toBe(1);
});
