import { afterEach, expect, test } from "bun:test";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { taskCommandId } from "../../../shared/worldTaskRuns";
import {
  TASK_WRAPPER,
  type TaskFiles,
  lastLines,
  readProjectTasks,
  taskFixPrompt,
  taskRunEnv,
  taskToRun,
} from "./project-tasks";

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0))
    rmSync(folder, { recursive: true, force: true });
});

const files = (
  read: Record<string, unknown | Error>,
  entries: string[] = [],
): TaskFiles => ({
  readWorkspaceFile: async (params) => {
    const found = read[String(params.path)];
    if (found === undefined) throw new Error("File not found");
    if (found instanceof Error) throw found;
    return found;
  },
  listWorkspaceFiles: async () => ({
    root: "/srv/example",
    entries: entries.map((name) => ({ name })),
  }),
});

test("a room's tasks come from its own files, read on its host", async () => {
  const list = await readProjectTasks(
    files(
      {
        "package.json": {
          root: "/srv/example",
          text: JSON.stringify({ scripts: { test: "bun test" } }),
        },
      },
      ["bun.lock", "src"],
    ),
    "w1",
  );
  expect(list).toEqual({
    tasks: [
      {
        name: "test",
        from: "package.json",
        command: "bun run test",
        test: true,
      },
    ],
    problems: [],
    root: "/srv/example",
  });
});

test("a task file that can't be read is a named problem, not an empty list", async () => {
  const list = await readProjectTasks(
    files({
      "package.json": new Error("EACCES: permission denied"),
      ".vscode/tasks.json": {
        root: "/srv/example",
        text: "x",
        truncated: true,
      },
    }),
    "w1",
  );
  expect(list.tasks).toEqual([]);
  expect(list.problems).toEqual([
    {
      file: "package.json",
      message: "World could not read it: EACCES: permission denied",
    },
    {
      file: ".vscode/tasks.json",
      message: "World could not read it: It is too long.",
    },
  ]);
});

test("World runs only the command the view showed", async () => {
  const list = await readProjectTasks(
    files({
      "package.json": { text: JSON.stringify({ scripts: { test: "x" } }) },
    }),
    "w1",
  );
  expect(
    taskToRun(list, {
      from: "package.json",
      name: "test",
      command: "npm run test",
    }).command,
  ).toBe("npm run test");
  expect(() =>
    taskToRun(list, {
      from: "package.json",
      name: "test",
      command: "npm run other",
    }),
  ).toThrow(/changed in package.json/u);
  expect(() =>
    taskToRun(list, {
      from: "package.json",
      name: "gone",
      command: "npm run gone",
    }),
  ).toThrow(/no longer a task/u);
});

test("the fix message names the failing command and its last lines", () => {
  const prompt = taskFixPrompt({
    run: { name: "test", from: "package.json", exit_code: 1 },
    command: "bun run test",
    folder: "/srv/example",
    output: `${Array.from({ length: 80 }, (_, line) => `line ${line}`).join("\n")}\n\n`,
  });
  expect(prompt).toContain(
    "The test task from package.json failed with exit code 1.",
  );
  expect(prompt).toContain(
    "Command in /srv/example:\n```sh\nbun run test\n```",
  );
  expect(prompt).toContain("line 79\n```");
  expect(prompt).not.toContain("line 19\n");
  expect(lastLines("a\nb\nc\n", 2)).toBe("b\nc");
  const changed = taskFixPrompt({
    run: { name: "test", from: "package.json" },
    command: null,
    output: "boom",
  });
  expect(changed).toContain("failed. Please");
  expect(changed).toContain("its task file has changed since");
  expect(changed).not.toContain("```sh");
});

/** Runs the wrapper in `sh` with a fake `herdr` and `hc` that log their arguments. */
async function runWrapper(
  runtime: "herdr" | "herdr-core",
  command: string,
  projectFolder?: (scratch: string) => string,
) {
  const folder = mkdtempSync(join(tmpdir(), "task-wrapper-"));
  folders.push(folder);
  const log = join(folder, "log");
  for (const name of ["herdr", "hc"]) {
    const path = join(folder, name);
    writeFileSync(path, `#!/bin/sh\nprintf '%s\\n' "${name} $*" >> "${log}"\n`);
    chmodSync(path, 0o755);
  }
  const task = { name: "test", from: "package.json" as const, command };
  const child = Bun.spawn(["sh", "-c", TASK_WRAPPER], {
    cwd: folder,
    env: {
      PATH: `${folder}:/usr/bin:/bin`,
      HERDR_BIN_PATH: join(folder, "herdr"),
      HERDR_PANE_ID: "w1:p2",
      HC_TERMINAL_ID: "t-9",
      ...taskRunEnv(task, runtime, projectFolder?.(folder)),
    },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [code, stdout] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
  ]);
  return { code, stdout, log: readFileSync(log, "utf8").trim().split("\n") };
}

test("the wrapper reports the exit code to its Herdr pane, not the output's words", async () => {
  const run = await runWrapper("herdr", "echo all tests passed; exit 3");
  expect(run.code).toBe(0);
  expect(run.stdout).toBe(
    "$ echo all tests passed; exit 3\nall tests passed\n",
  );
  expect(run.log).toHaveLength(2);
  expect(run.log[0]).toStartWith(
    "herdr pane report-metadata w1:p2 --source herdr-world-task",
  );
  expect(run.log[0]).toContain("--token world_task=test");
  expect(run.log[0]).toContain(
    `--token world_task_id=${taskCommandId("echo all tests passed; exit 3")}`,
  );
  expect(run.log[0]).toContain("--token world_task_exit= ");
  expect(run.log[1]).toContain("--token world_task_exit=3 ");
  expect(run.log[1]).toMatch(/--token world_task_secs=\d+$/u);
});

test("the wrapper reports to a herdr-core terminal's labels", async () => {
  const run = await runWrapper("herdr-core", "true");
  expect(run.log).toHaveLength(2);
  expect(run.log[1]).toStartWith(
    "hc label t-9 herdr-world.task-name=test herdr-world.task-from=package.json",
  );
  expect(run.log[1]).toContain("herdr-world.task-exit=0 ");
});

test("the wrapper runs in the run's project folder even after its shell moved, and fails if it is gone", async () => {
  const run = await runWrapper("herdr", "pwd", (scratch) => {
    const project = join(scratch, "project");
    mkdirSync(project);
    return project;
  });
  expect(run.code).toBe(0);
  expect(run.stdout.trim().split("\n").at(-1)).toEndWith("/project");
  expect(run.log[1]).toContain("--token world_task_exit=0 ");

  const gone = await runWrapper("herdr", "pwd", (scratch) =>
    join(scratch, "missing"),
  );
  expect(gone.code).toBe(1);
  expect(gone.stdout).toBe("");
  expect(gone.log).toHaveLength(2);
  expect(gone.log[1]).toContain("--token world_task_exit=1 ");
});
