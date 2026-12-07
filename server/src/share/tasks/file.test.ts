import { expect, test } from "bun:test";
import {
  emptyShareTasksFile,
  type ShareTasksFile,
  ShareTasksFileError,
  serializeShareTasksFile,
} from "../../../../shared/shareTasks";
import {
  readShareTasks,
  SHARE_TASKS_READ_SCRIPT,
  SHARE_TASKS_WRITE_SCRIPT,
  writeShareTasks,
} from "./file";
import { fakeContainer } from "./testing/container";
import { updateShareTasks } from "./update";

const devA = { world: "a1b2c3d4e5f60718", name: "Dev A" };

const withTask = (file: ShareTasksFile, id: string): ShareTasksFile => ({
  ...file,
  tasks: [
    ...file.tasks,
    {
      id,
      title: `Task ${id}`,
      body: "",
      owner: devA,
      helpers: [],
      branch: `share/${id}`,
      worktree: `/workspace/tasks/${id}`,
      revision: 0,
    },
  ],
});

test("the scripts are fixed text that names only World's own paths", () => {
  for (const script of [SHARE_TASKS_READ_SCRIPT, SHARE_TASKS_WRITE_SCRIPT]) {
    expect(script).toContain("/workspace/state/share");
    expect(script).toContain("flock");
  }
  // A write compares under the exclusive lock, then renames a temporary file.
  expect(SHARE_TASKS_WRITE_SCRIPT).toContain("flock -x");
  expect(SHARE_TASKS_WRITE_SCRIPT).toMatch(/cat > "\$t"\nmv -f "\$t"/);
  expect(SHARE_TASKS_READ_SCRIPT).toContain("flock -s");
});

test("no file reads as an empty list; a write creates it and reads back", async () => {
  const box = fakeContainer();
  const first = await readShareTasks(box);
  expect(first).toEqual({ digest: null, file: emptyShareTasksFile() });
  const next = withTask({ ...first.file, revision: 1 }, "t-abcd1234");
  const written = await writeShareTasks(box, first.digest, next);
  expect(written.status).toBe("written");
  const again = await readShareTasks(box);
  expect(again.file).toEqual(next);
  expect(written).toEqual({ status: "written", digest: again.digest! });
});

test("a write based on an old version is a conflict and writes nothing", async () => {
  const box = fakeContainer();
  const read = await readShareTasks(box);
  await writeShareTasks(box, read.digest, withTask(read.file, "t-aaaa1111"));
  const stale = await writeShareTasks(
    box,
    read.digest,
    withTask(read.file, "t-bbbb2222"),
  );
  expect(stale).toEqual({ status: "conflict" });
  expect((await readShareTasks(box)).file.tasks.map((t) => t.id)).toEqual([
    "t-aaaa1111",
  ]);
});

test("two Worlds writing at once: the second re-reads and keeps both changes", async () => {
  const box = fakeContainer();
  // World B writes between World A's read and World A's write.
  box.beforeWrite = () => {
    box.text = serializeShareTasksFile(
      withTask({ ...emptyShareTasksFile(), revision: 1 }, "t-bbbb2222"),
    );
  };
  const update = await updateShareTasks(box, (file) => ({
    file: withTask(file, "t-aaaa1111"),
    result: "added",
  }));
  expect(update.status).toBe("written");
  const read = await readShareTasks(box);
  expect(read.file.tasks.map((t) => t.id)).toEqual([
    "t-bbbb2222",
    "t-aaaa1111",
  ]);
  expect(read.file.revision).toBe(2);
  expect(box.writes).toBe(1);
});

test("a change refused on the re-read version writes nothing", async () => {
  const box = fakeContainer();
  box.beforeWrite = () => {
    box.text = serializeShareTasksFile(
      withTask({ ...emptyShareTasksFile(), revision: 1 }, "t-bbbb2222"),
    );
  };
  const update = await updateShareTasks(box, (file) =>
    file.tasks.length > 0
      ? { refused: "The list is taken." }
      : { file: withTask(file, "t-aaaa1111"), result: null },
  );
  expect(update).toMatchObject({
    status: "refused",
    detail: "The list is taken.",
  });
  expect(box.writes).toBe(0);
});

test("a file that keeps changing gives up after a bounded number of tries", async () => {
  const box = fakeContainer();
  let other = 0;
  const interfere = () => {
    other += 1;
    box.text = serializeShareTasksFile({
      ...emptyShareTasksFile(),
      revision: other,
    });
    box.beforeWrite = interfere;
  };
  box.beforeWrite = interfere;
  const update = await updateShareTasks(box, (file) => ({
    file,
    result: null,
  }));
  expect(update).toEqual({ status: "conflict" });
  expect(other).toBe(3);
});

test("a malformed, busy or unconfirmed file is refused plainly", async () => {
  const bad = fakeContainer({ text: "{nope" });
  await expect(readShareTasks(bad)).rejects.toThrow("not JSON");
  const busy = fakeContainer();
  busy.failWith = 75;
  await expect(readShareTasks(busy)).rejects.toThrow("busy");
  await expect(
    writeShareTasks(busy, null, emptyShareTasksFile()),
  ).rejects.toBeInstanceOf(ShareTasksFileError);
  const odd = fakeContainer();
  odd.runInput = async () => ({ code: 0, stdout: "maybe\n" });
  await expect(
    writeShareTasks(odd, null, emptyShareTasksFile()),
  ).rejects.toThrow("did not confirm");
  // World never sends a file it would refuse to read back.
  await expect(
    writeShareTasks(fakeContainer(), null, {
      ...emptyShareTasksFile(),
      tasks: [
        {
          ...withTask(emptyShareTasksFile(), "t-aaaa1111").tasks[0]!,
          title: "",
        },
      ],
    }),
  ).rejects.toThrow("no valid title");
});
