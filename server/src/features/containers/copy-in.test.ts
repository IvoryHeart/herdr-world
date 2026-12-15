import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Value } from "typebox/value";
import type { EngineRun } from "../../containers/engines";
import { PAIR_BOX_IMAGE } from "../../containers/placement";
import { fakeCopyProcess } from "../../share/testing/copy-process";
import { admitVerb } from "../../verbs/admission";
import type { Admission } from "../../verbs/types";
import { copyInSummary } from "./copy-in";
import { createContainers } from "./service";
import { containersVerbs } from "./verbs";

const verb = containersVerbs.find(
  (v) => v.name === "world.containers.copy_in",
)!;
const ID = "e".repeat(64);

let root = "";
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "copy-in-verb-test-")));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

/** Docker answering `ps` with the given containers, as `name:state:share`. */
function engine(rows: string[]): EngineRun {
  return async (argv) => {
    if (argv[1] !== "ps") return { code: 0, stdout: "", stderr: "" };
    const lines = rows.map((row) => {
      const [name, state, share] = row.split(":");
      return JSON.stringify({
        ID,
        Names: name,
        Labels: share ? `herdr-world.share=${share}` : "",
        Image: PAIR_BOX_IMAGE,
        State: state,
        Status: state,
      });
    });
    return { code: 0, stdout: lines.join("\n"), stderr: "" };
  };
}

function service(rows: string[]) {
  const copy = fakeCopyProcess();
  const history: string[] = [];
  const containers = createContainers({
    run: engine(rows),
    homeDir: join(root, "home"),
    copyProcess: copy.process,
    tempRoot: root,
    copyHistory: {
      async record(summary) {
        history.push(summary);
      },
    },
  });
  return { containers, copy, history };
}

test("copy-in needs the person's action in the browser and a valid item list", () => {
  const admission: Admission = {
    actor: "browser",
    authorized: () => true,
    capabilities: () => new Set(["world"]),
    preconditions: () => true,
  };
  const params = {
    engine: "docker",
    name: "herdr-world-share-demo",
    id: "a".repeat(64),
    items: [{ kind: "file", path: "/home/example/plan.md" }],
  };
  expect(verb.policy.browser).toBe("acknowledge");
  expect(verb.policy.assistant).toBe("deny");
  expect(() => admitVerb(verb, params, admission)).toThrow("--user-action");
  admitVerb(verb, { ...params, user_action: true }, admission);
  const check = (items: unknown) =>
    Value.Check(verb.input, { ...params, items });
  expect(check([])).toBe(false);
  expect(check([{ kind: "folder", path: "/x" }])).toBe(false);
  expect(check([{ kind: "repository", path: "/x" }])).toBe(false);
  expect(check([{ kind: "file", path: "/x", mode: "0777" }])).toBe(false);
  expect(
    check(Array.from({ length: 21 }, () => ({ kind: "file", path: "/x" }))),
  ).toBe(false);
});

test("a stranger's container and a stopped one are refused before anything is read or sent", async () => {
  const path = join(root, "plan.md");
  await writeFile(path, "x");
  const items = [{ kind: "file", path }];
  const { containers, copy } = service([
    "someone-else:running:",
    "herdr-world-share-demo:exited:demo",
  ]);
  await expect(
    containers.handle("world.containers.copy_in", {
      engine: "docker",
      name: "someone-else",
      items,
    }),
  ).rejects.toThrow("isn't one of World's shared containers");
  await expect(
    containers.handle("world.containers.copy_in", {
      engine: "docker",
      name: "herdr-world-share-demo",
      items,
    }),
  ).rejects.toThrow("Start herdr-world-share-demo before copying into it.");
  expect(copy.calls).toEqual([]);
});

test("a container whose name and share label disagree is refused, so nothing reaches the label's container", async () => {
  const path = join(root, "plan.md");
  await writeFile(path, "x");
  const items = [{ kind: "file", path }];
  // Labelled as share `demo`, which derives herdr-world-share-demo, but
  // named as another; and one named for `demo` but labelled `other`.
  const { containers, copy } = service([
    "herdr-world-share-other:running:demo",
    "herdr-world-share-demo:running:other",
  ]);
  for (const name of ["herdr-world-share-other", "herdr-world-share-demo"])
    await expect(
      containers.handle("world.containers.copy_in", {
        engine: "docker",
        name,
        items,
      }),
    ).rejects.toThrow("isn't one of World's shared containers");
  expect(copy.calls).toEqual([]);
});

test("each item's outcome is returned and recorded in World's history", async () => {
  const path = join(root, "plan.md");
  await writeFile(path, "# Plan\n");
  const { containers, copy, history } = service([
    "herdr-world-share-demo:running:demo",
  ]);
  const reply = await containers.handle("world.containers.copy_in", {
    engine: "docker",
    name: "herdr-world-share-demo",
    items: [
      { kind: "file", path },
      { kind: "file", path: join(root, "missing.txt") },
    ],
  });
  expect(reply).toMatchObject({
    container: "herdr-world-share-demo",
    history_recorded: true,
    results: [
      { status: "copied", destination: "/workspace/shared/plan.md" },
      {
        status: "refused",
        reason: `${join(root, "missing.txt")} doesn't exist.`,
      },
    ],
  });
  // The copy runs on the engine's id for the container, not its name.
  expect(copy.calls[0]?.argv.slice(0, 5)).toEqual([
    "docker",
    "exec",
    "-u",
    "box",
    "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
  ]);
  expect(history).toEqual([
    `Copied file ${path} into herdr-world-share-demo at /workspace/shared/plan.md`,
    `Refused to copy file ${join(root, "missing.txt")} into herdr-world-share-demo: ${join(root, "missing.txt")} doesn't exist.`,
  ]);
  expect((await readdir(root)).sort()).toEqual(["plan.md"]);
});

test("a copy-in confirmed for a container since removed and made again under the same name is refused, and copies nothing", async () => {
  const path = join(root, "plan.md");
  await writeFile(path, "# Plan\n");
  const { containers, copy } = service(["herdr-world-share-demo:running:demo"]);
  await expect(
    containers.handle("world.containers.copy_in", {
      engine: "docker",
      name: "herdr-world-share-demo",
      id: "c".repeat(12),
      items: [{ kind: "file", path }],
    }),
  ).rejects.toThrow("removed and made again since you looked");
  expect(copy.calls).toEqual([]);
});

test("history lines name repositories with their branch", () => {
  expect(
    copyInSummary(
      {
        item: {
          kind: "repository",
          path: "/home/example/src/api",
          branch: "main",
        },
        status: "failed",
        reason: "Docker couldn't make a folder.",
      },
      "herdr-world-share-demo",
    ),
  ).toBe(
    "Failed to copy repository /home/example/src/api (branch main) into herdr-world-share-demo: Docker couldn't make a folder.",
  );
});
