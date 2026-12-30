import { expect, test } from "bun:test";
import {
  findProjectTask,
  packageManagerOf,
  parseJsonc,
  projectTasks,
  shellWord,
} from "./projectTasks";

const missing = { state: "missing" } as const;
const text = (value: unknown) =>
  ({
    state: "text",
    text: typeof value === "string" ? value : JSON.stringify(value),
  }) as const;

test("package.json scripts run through the lockfile's package manager, test first", () => {
  const list = projectTasks({
    packageJson: text({
      scripts: { build: "tsc", test: "bun test", "lint:fix": "x", odd: 3 },
    }),
    vscodeTasks: missing,
    lockfiles: ["pnpm-lock.yaml", "yarn.lock"],
  });
  expect(list.problems).toEqual([]);
  expect(list.tasks).toEqual([
    {
      name: "test",
      from: "package.json",
      command: "pnpm run test",
      test: true,
    },
    { name: "build", from: "package.json", command: "pnpm run build" },
    { name: "lint:fix", from: "package.json", command: "pnpm run lint:fix" },
  ]);
  expect(packageManagerOf([])).toBe("npm");
  expect(packageManagerOf(["bun.lock", "yarn.lock"])).toBe("bun");
});

test("a script name with shell characters is quoted, never interpreted", () => {
  expect(shellWord("plain:name")).toBe("plain:name");
  expect(shellWord("a; rm -rf x")).toBe("'a; rm -rf x'");
  expect(shellWord("it's")).toBe(`'it'\\''s'`);
  const list = projectTasks({
    packageJson: text({ scripts: { "x $(y)": "z" } }),
    vscodeTasks: missing,
    lockfiles: [],
  });
  expect(list.tasks[0]?.command).toBe("npm run 'x $(y)'");
});

test("tasks.json with comments and trailing commas lists shell and process tasks", () => {
  const list = projectTasks({
    packageJson: missing,
    vscodeTasks: text(`{
      // VS Code writes comments
      "version": "2.0.0",
      "tasks": [
        { "label": "unit", "type": "shell", "command": "make", "args": ["unit tests"],
          "group": { "kind": "test", "isDefault": true } },
        { "label": "serve", "type": "process", "command": "\${workspaceFolder}/bin/serve", "args": ["--port", "8080"], },
        { "label": "picked", "command": "echo \${input:thing}" },
        { "label": "npm task", "type": "npm", "script": "build" },
        /* no label */ { "command": "true" },
      ],
    }`),
    lockfiles: [],
  });
  expect(list.problems).toEqual([]);
  expect(list.tasks).toEqual([
    {
      name: "unit",
      from: ".vscode/tasks.json",
      command: "make 'unit tests'",
      test: true,
    },
    {
      name: "serve",
      from: ".vscode/tasks.json",
      command: "./bin/serve --port 8080",
    },
  ]);
  expect(findProjectTask(list, ".vscode/tasks.json", "serve")?.command).toBe(
    "./bin/serve --port 8080",
  );
  expect(findProjectTask(list, "package.json", "serve")).toBeUndefined();
});

test("a task file that can't be read or parsed is named as a problem, the other still lists", () => {
  const list = projectTasks({
    packageJson: { state: "unreadable", message: "permission denied" },
    vscodeTasks: text({ tasks: [{ label: "ok", command: "true" }] }),
    lockfiles: [],
  });
  expect(list.problems).toEqual([
    {
      file: "package.json",
      message: "World could not read it: permission denied",
    },
  ]);
  expect(list.tasks.map((task) => task.name)).toEqual(["ok"]);
  const broken = projectTasks({
    packageJson: text("{ not json"),
    vscodeTasks: text({ tasks: "nope" }),
    lockfiles: [],
  });
  expect(broken.tasks).toEqual([]);
  expect(broken.problems.map((problem) => problem.file)).toEqual([
    "package.json",
    ".vscode/tasks.json",
  ]);
  expect(broken.problems[0]?.message).toStartWith("It is not valid JSON");
  expect(broken.problems[1]?.message).toBe("Its tasks field is not a list.");
});

test("JSONC keeps comment-like text inside strings", () => {
  expect(parseJsonc(`{"a": "http://x//y", /* c */ "b": [1,],}`)).toEqual({
    a: "http://x//y",
    b: [1],
  });
});
