import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ShareFileError } from "../../../../shared/shareFields";
import {
  emptyShareTasksFile,
  type ShareTasksFile,
  serializeShareTasksFile,
} from "../../../../shared/shareTasks";
import { runProcessWithCodeTimeout } from "../../utils/process-utils";
import { runProcessWithInputTimeout } from "../../workspace/process";
import type { ShareHost } from "../state-file";
import { fakeContainer, gateReads } from "../testing/container";
import { shareTasksFile } from "./file";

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
  for (const script of [
    shareTasksFile.script.read,
    shareTasksFile.script.write,
  ]) {
    expect(script).toContain("/workspace/state/share");
    expect(script).toContain("flock");
  }
  // A write compares under the exclusive lock, then renames a temporary file
  // only once it holds exactly the framed bytes.
  expect(shareTasksFile.script.write).toContain("flock -x");
  expect(shareTasksFile.script.write).toMatch(
    /head -c "\$bytes" > "\$t"\n[^\n]+\n\[ "\$got" = "\$want" \][^\n]+\nmv -f "\$t"/,
  );
  expect(shareTasksFile.script.read).toContain("flock -s");
});

test("no file reads as an empty list; a write creates it and reads back", async () => {
  const box = fakeContainer();
  const first = await shareTasksFile.read(box);
  expect(first).toEqual({ digest: null, file: emptyShareTasksFile() });
  const next = withTask({ ...first.file, revision: 1 }, "t-abcd1234");
  const written = await shareTasksFile.write(box, first.digest, next);
  expect(written.status).toBe("written");
  const again = await shareTasksFile.read(box);
  expect(again.file).toEqual(next);
  expect(written).toEqual({ status: "written", digest: again.digest! });
});

test("a write based on an old version is a conflict and writes nothing", async () => {
  const box = fakeContainer();
  const read = await shareTasksFile.read(box);
  await shareTasksFile.write(
    box,
    read.digest,
    withTask(read.file, "t-aaaa1111"),
  );
  const stale = await shareTasksFile.write(
    box,
    read.digest,
    withTask(read.file, "t-bbbb2222"),
  );
  expect(stale).toEqual({ status: "conflict" });
  expect((await shareTasksFile.read(box)).file.tasks.map((t) => t.id)).toEqual([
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
  const update = await shareTasksFile.update(box, (file) => ({
    file: withTask(file, "t-aaaa1111"),
    result: "added",
  }));
  expect(update.status).toBe("written");
  const read = await shareTasksFile.read(box);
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
  const update = await shareTasksFile.update(box, (file) =>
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
  const update = await shareTasksFile.update(box, (file) => ({
    file,
    result: null,
  }));
  expect(update).toEqual({ status: "conflict" });
  expect(other).toBe(3);
});

test("a malformed, busy or unconfirmed file is refused plainly", async () => {
  const bad = fakeContainer({ text: "{nope" });
  await expect(shareTasksFile.read(bad)).rejects.toThrow("not JSON");
  const busy = fakeContainer();
  busy.failWith = 75;
  await expect(shareTasksFile.read(busy)).rejects.toThrow("busy");
  await expect(
    shareTasksFile.write(busy, null, emptyShareTasksFile()),
  ).rejects.toBeInstanceOf(ShareFileError);
  const odd = fakeContainer();
  odd.runInput = async () => ({ code: 0, stdout: "maybe\n" });
  await expect(
    shareTasksFile.write(odd, null, emptyShareTasksFile()),
  ).rejects.toThrow("did not confirm");
  // World never sends a file it would refuse to read back.
  await expect(
    shareTasksFile.write(fakeContainer(), null, {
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

/**
 * The real tasks-file scripts, run by `sh` against a scratch folder in place
 * of the container's state folder. A host without util-linux `flock`
 * (macOS) gets a stand-in that takes no lock, and this host runs one write
 * script at a time in its place; with `flock` the scripts lock as in the
 * container. Either way what the race checks is the writer's digest
 * comparison. `control` removes that comparison from the write script.
 */
function scriptHost(control = false): ShareHost & { dispose(): void } {
  const root = mkdtempSync(join(tmpdir(), "share-state-"));
  const dir = join(root, "share");
  const bin = join(root, "bin");
  let path = "";
  let queue: Promise<unknown> = Promise.resolve();
  const locked = !Bun.which("flock");
  if (locked) {
    mkdirSync(bin);
    writeFileSync(join(bin, "flock"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    path = `PATH='${bin}':"$PATH"\n`;
  }
  const local = (script: string) => {
    let text = script.replaceAll("/workspace/state/share", dir);
    if (control && script === shareTasksFile.script.write) {
      const check =
        '[ "$current" = "$expected" ] || { echo conflict; exit 0; }';
      expect(text.split(check)).toHaveLength(2);
      text = text.replace(check, ":");
    }
    return ["sh", "-c", path + text];
  };
  return {
    run: (script, timeoutMs) =>
      runProcessWithCodeTimeout(local(script), timeoutMs),
    runInput: (script, input, timeoutMs) => {
      const write = () =>
        runProcessWithInputTimeout(local(script), input, timeoutMs);
      if (!locked) return write();
      const done = queue.then(write);
      queue = done.catch(() => undefined);
      return done;
    },
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
}

/** Two updates that read the same version before either writes. */
async function race(host: ShareHost) {
  const log = gateReads(host, shareTasksFile);
  const add = (id: string) =>
    shareTasksFile.update(host, (file) => ({
      file: withTask(file, id),
      result: id,
    }));
  const outcomes = await Promise.all([add("t-aaaa1111"), add("t-bbbb2222")]);
  const { file } = await shareTasksFile.read(host);
  return { log, outcomes, ids: file.tasks.map((task) => task.id) };
}

test("the real write script: two writers with the same digest, one written and one conflict, and the winner's task kept", async () => {
  const host = scriptHost();
  try {
    const { log, outcomes, ids } = await race(host);
    const writes = log.filter((each) => each.kind === "write");
    expect(writes.slice(0, 2).map((each) => each.expected)).toEqual([
      "absent",
      "absent",
    ]);
    expect(writes.map((each) => each.answer)).toEqual([
      "written",
      "conflict",
      "written",
    ]);
    // The loser read again and applied its change to the winner's file.
    expect(outcomes.map((each) => each.status)).toEqual(["written", "written"]);
    expect(ids.sort()).toEqual(["t-aaaa1111", "t-bbbb2222"]);
  } finally {
    host.dispose();
  }
});

test("control: without the digest comparison the second writer overwrites the winner", async () => {
  // The check above must fail against this writer: both land, one task is lost.
  const host = scriptHost(true);
  try {
    const { log, ids } = await race(host);
    expect(
      log.filter((each) => each.kind === "write").map((each) => each.answer),
    ).toEqual(["written", "written"]);
    expect(ids).toHaveLength(1);
  } finally {
    host.dispose();
  }
});
