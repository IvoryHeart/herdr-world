import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Value } from "typebox/value";
import type { EngineRun } from "../../containers/engines";
import { PAIR_BOX_IMAGE } from "../../containers/placement";
import { sha256Of } from "../../share/file-source";
import { fakeCopyProcess } from "../../share/testing/copy-process";
import { admitVerb } from "../../verbs/admission";
import type { Admission } from "../../verbs/types";
import { createContainers } from "./service";
import { pullSummary, pushSummary } from "./share-update";
import { containersVerbs } from "./verbs";

const ID = "e".repeat(64);
const COMMIT = "b".repeat(40);
const verbNamed = (name: string) => {
  const found = containersVerbs.find((v) => v.name === name);
  if (!found) throw new Error(`no verb ${name}`);
  return found;
};

let root = "";
beforeEach(async () => {
  root = await realpath(
    await mkdtemp(join(tmpdir(), "share-update-verb-test-")),
  );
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

/** A container whose shared `plan.md` holds "old\n". */
function service(rows: string[]) {
  const copy = fakeCopyProcess((argv) => {
    const at = argv.indexOf("box");
    const [program, first] = at >= 0 ? argv.slice(at + 2) : [];
    if (program === "stat") return { stdout: "regular file:4\n" };
    if (program === "dd" && first?.startsWith("if="))
      return { stdout: "old\n" };
    return {};
  });
  const history: string[] = [];
  const containers = createContainers({
    run: engine(rows),
    homeDir: join(root, "home"),
    copyProcess: copy.process,
    tempRoot: root,
    updateHistory: {
      async record(command, summary) {
        history.push(`${command}: ${summary}`);
      },
    },
  });
  return { containers, copy, history };
}

const admission: Admission = {
  actor: "browser",
  authorized: () => true,
  capabilities: () => new Set(["world"]),
  preconditions: () => true,
};

test("previews need the person's action; applying also needs a yes and the preview's values", () => {
  const item = { kind: "file", path: "/home/example/plan.md" };
  // The engine and the full id of the container the person saw (R2-B3).
  const name = "herdr-world-share-demo";
  const target = { engine: "docker", id: "a".repeat(64) };
  for (const method of [
    "world.containers.push_preview",
    "world.containers.pull_preview",
  ]) {
    const verb = verbNamed(method);
    expect(verb.policy.browser).toBe("acknowledge");
    expect(verb.policy.assistant).toBe("deny");
  }
  const preview = verbNamed("world.containers.push_preview");
  expect(() =>
    admitVerb(preview, { ...target, name, item }, admission),
  ).toThrow("--user-action");
  admitVerb(preview, { ...target, name, item, user_action: true }, admission);
  const push = verbNamed("world.containers.push");
  const expected = {
    container_sha256: "0".repeat(64),
    local_sha256: "1".repeat(64),
  };
  expect(() =>
    admitVerb(
      push,
      { ...target, name, item, expected, user_action: true },
      admission,
    ),
  ).toThrow("--yes");
  admitVerb(
    push,
    { ...target, name, item, expected, user_action: true, confirmed: true },
    admission,
  );
  expect(
    Value.Check(push.input, {
      ...target,
      name,
      item,
      expected: { sha256: "x" },
    }),
  ).toBe(false);
  const pull = verbNamed("world.containers.pull");
  const pullItem = {
    kind: "repository",
    folder: "api",
    branch: "main",
    path: "/home/example/api",
  };
  expect(
    Value.Check(pull.input, {
      ...target,
      name,
      item: pullItem,
      expected: { old_commit: null, new_commit: COMMIT },
    }),
  ).toBe(true);
  expect(
    Value.Check(pull.input, {
      ...target,
      name,
      item: pullItem,
      expected: { old_commit: null, new_commit: "HEAD" },
    }),
  ).toBe(false);
});

test("a stranger's container and a stopped one are refused before anything is read", async () => {
  const { containers, copy } = service([
    "someone-else:running:",
    "herdr-world-share-demo:exited:demo",
  ]);
  const item = { kind: "file", name: "plan.md", folder: root };
  await expect(
    containers.handle("world.containers.pull_preview", {
      engine: "docker",
      name: "someone-else",
      item,
    }),
  ).rejects.toThrow("isn't one of World's shared containers");
  await expect(
    containers.handle("world.containers.push_preview", {
      engine: "docker",
      name: "herdr-world-share-demo",
      item: { kind: "file", path: join(root, "plan.md") },
    }),
  ).rejects.toThrow("Start herdr-world-share-demo before pushing into it.");
  await expect(
    containers.handle("world.containers.pull", {
      engine: "docker",
      name: "herdr-world-share-demo",
      item,
      expected: { sha256: "0".repeat(64) },
    }),
  ).rejects.toThrow("Start herdr-world-share-demo before pulling from it.");
  expect(copy.calls).toEqual([]);
});

test("a preview or apply confirmed for a container made again under the same name is refused and reads nothing", async () => {
  const { containers, copy } = service(["herdr-world-share-demo:running:demo"]);
  const stale = {
    engine: "docker",
    name: "herdr-world-share-demo",
    id: "c".repeat(12),
  };
  const push = { kind: "file", path: join(root, "plan.md") };
  const pull = { kind: "file", name: "plan.md", folder: root };
  for (const [method, extra] of [
    ["world.containers.push_preview", { item: push }],
    [
      "world.containers.push",
      {
        item: push,
        expected: {
          container_sha256: "0".repeat(64),
          local_sha256: "0".repeat(64),
        },
      },
    ],
    ["world.containers.pull_preview", { item: pull }],
    [
      "world.containers.pull",
      { item: pull, expected: { sha256: "0".repeat(64) } },
    ],
  ] as const)
    await expect(
      containers.handle(method, { ...stale, ...extra }),
    ).rejects.toThrow("removed and made again since you looked");
  expect(copy.calls).toEqual([]);
});

test("an apply whose values don't fit its item is refused as needing a preview", async () => {
  const { containers } = service(["herdr-world-share-demo:running:demo"]);
  await expect(
    containers.handle("world.containers.push", {
      engine: "docker",
      name: "herdr-world-share-demo",
      item: { kind: "file", path: join(root, "plan.md") },
      expected: { old_commit: null, new_commit: COMMIT },
    }),
  ).rejects.toThrow("Preview it first.");
});

test("a preview records nothing; an applied push and pull are each one history change", async () => {
  const plan = join(root, "plan.md");
  await writeFile(plan, "new\n");
  const { containers, history } = service([
    "herdr-world-share-demo:running:demo",
  ]);
  const name = "herdr-world-share-demo";
  const item = { kind: "file", path: plan };
  const preview = await containers.handle("world.containers.push_preview", {
    engine: "docker",
    name,
    item,
  });
  expect(preview).toMatchObject({
    container: name,
    preview: { status: "ready" },
  });
  expect(history).toEqual([]);
  const expected = {
    container_sha256: sha256Of(new TextEncoder().encode("old\n")),
    local_sha256: sha256Of(new TextEncoder().encode("new\n")),
  };
  const pushed = await containers.handle("world.containers.push", {
    engine: "docker",
    name,
    item,
    expected,
  });
  expect(pushed).toMatchObject({
    result: { status: "done" },
    history_recorded: true,
  });
  const pulled = await containers.handle("world.containers.pull", {
    engine: "docker",
    name,
    item: { kind: "file", name: "plan.md", folder: root },
    expected: { sha256: "0".repeat(64) },
  });
  expect(pulled).toMatchObject({ result: { status: "refused" } });
  expect(history).toEqual([
    `share.push: Pushed file ${plan} into ${name} at /workspace/shared/plan.md (4 bytes to 4 bytes)`,
    `share.pull: Refused to pull file plan.md from ${name} into ${root}: ${plan} already exists; World never replaces a file when pulling.`,
  ]);
  expect((await readdir(root)).sort()).toEqual(["plan.md"]);
});

test("history lines name branches with their commits, and never hold more than the reason", () => {
  expect(
    pushSummary(
      {
        item: {
          kind: "repository",
          path: "/home/example/src/api",
          branch: "main",
        },
        status: "done",
        destination: "/workspace/api",
        change: {
          kind: "repository",
          branch: "main",
          ref: "refs/heads/main",
          from: "a".repeat(40),
          to: COMMIT,
          commits: 1,
          files: ["x"],
          files_total: 1,
        },
      },
      "herdr-world-share-demo",
    ),
  ).toBe(
    `Pushed repository /home/example/src/api (branch main) into herdr-world-share-demo at /workspace/api (${"a".repeat(12)} to ${"b".repeat(12)}, 1 commit)`,
  );
  expect(
    pullSummary(
      {
        item: {
          kind: "repository",
          folder: "api",
          branch: "main",
          path: "/home/example/src/api",
        },
        status: "unchanged",
      },
      "herdr-world-share-demo",
    ),
  ).toBe(
    "Pulled nothing for branch main of api from herdr-world-share-demo into /home/example/src/api: it was already the same",
  );
});
