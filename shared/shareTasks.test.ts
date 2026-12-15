import { expect, test } from "bun:test";
import { ShareFileError } from "./shareFields";
import {
  emptyShareTasksFile,
  parseShareTasksFile,
  parseWorldShareTasks,
  SHARE_TASK_LIMITS,
  type ShareTask,
  serializeShareTasksFile,
  type WorldShareTasks,
} from "./shareTasks";

const devA = { world: "a1b2c3d4e5f60718", name: "Dev A" };
const devB = { world: "b1b2c3d4e5f60718", name: "Dev B" };

const task = (
  id = "t-abcd1234",
  extra: Partial<ShareTask> = {},
): ShareTask => ({
  id,
  title: "Fix the login form",
  body: "Steps:\n\t1. open it",
  owner: devA,
  helpers: [],
  branch: `share/${id}`,
  worktree: `/workspace/tasks/${id}`,
  revision: 0,
  ...extra,
});

const file = (...tasks: unknown[]) =>
  JSON.stringify({ version: 1, revision: 3, tasks });

test("a tasks file round-trips through World's writer and parser", () => {
  const written = {
    version: 1 as const,
    revision: 4,
    tasks: [
      task("t-abcd1234", {
        offer: { to: devB, at: 10 },
        helpers: [devB],
        run: {
          by: devA,
          help: false,
          terminal: "c1:7",
          startedAt: 9,
          claim: "abcd1234efgh5678",
        },
        revision: 2,
      }),
      task("t-wxyz5678", { creating: { repository: "checkout-api" } }),
    ],
  };
  expect(parseShareTasksFile(serializeShareTasksFile(written))).toEqual(
    written,
  );
  expect(
    parseShareTasksFile(serializeShareTasksFile(emptyShareTasksFile())),
  ).toEqual({ version: 1, revision: 0, tasks: [] });
});

test("a malformed tasks file is refused plainly, with the reason", () => {
  const refusals: [string, string][] = [
    ["{not json", "is not JSON"],
    [JSON.stringify({ version: 2, revision: 0, tasks: [] }), "not a version"],
    [JSON.stringify({ version: 1, tasks: [] }), "no revision"],
    [file({ ...task(), id: "../etc" }), "no valid id"],
    [file({ ...task(), title: "" }), "no valid title"],
    [file({ ...task(), title: "a‮b" }), "no valid title"],
    [file({ ...task(), body: "x\u0007" }), "no valid body"],
    [
      file({ ...task(), owner: { world: "A", name: "Dev A" } }),
      "no valid owner",
    ],
    [
      file({ ...task(), worktree: "/workspace/home" }),
      "another branch or worktree",
    ],
    [file({ ...task(), branch: "main" }), "another branch or worktree"],
    [file({ ...task(), helpers: [{ name: "x" }] }), "not a person"],
    [file({ ...task(), offer: { to: devB } }), "no valid offer"],
    [
      file({ ...task(), run: { by: devA, help: "yes", startedAt: 1 } }),
      "no valid run",
    ],
    [
      file({
        ...task(),
        run: { by: devA, help: false, startedAt: 1, claim: "x y" },
      }),
      "no valid run",
    ],
    [
      file({ ...task(), creating: { repository: "../home" } }),
      "no valid creation",
    ],
    [file({ ...task(), revision: -1 }), "no valid revision"],
    [file(task(), task()), "appears twice"],
  ];
  for (const [text, reason] of refusals) {
    expect(() => parseShareTasksFile(text)).toThrow(ShareFileError);
    expect(() => parseShareTasksFile(text)).toThrow(reason);
  }
});

test("a tasks file over its bounds is refused, never cut", () => {
  const many = Array.from({ length: SHARE_TASK_LIMITS.tasks + 1 }, (_, n) =>
    task(`t-${String(n).padStart(8, "0")}`),
  );
  expect(() => parseShareTasksFile(file(...many))).toThrow(
    "more than 64 tasks",
  );
  expect(() =>
    parseShareTasksFile(file(task("t-abcd1234", { title: "x".repeat(121) }))),
  ).toThrow("no valid title");
  expect(() =>
    parseShareTasksFile(" ".repeat(SHARE_TASK_LIMITS.fileBytes + 1)),
  ).toThrow("too large");
  expect(() =>
    parseShareTasksFile(
      file(task("t-abcd1234", { helpers: Array(9).fill(devB) })),
    ),
  ).toThrow("no valid helpers");
});

test("a published task list parses back; a malformed one is dropped", () => {
  const published: WorldShareTasks = {
    me: devB,
    hosts: [
      {
        connection_id: "box",
        generation: 2,
        state: "ready",
        as_of: 5,
        revision: 3,
        tasks: [task()],
      },
      {
        connection_id: "other",
        generation: 1,
        state: "unavailable",
        as_of: null,
        revision: null,
        tasks: [],
        reason: "World could not read the share's tasks: busy",
      },
    ],
  };
  expect(parseWorldShareTasks(published)).toEqual(published);
  expect(parseWorldShareTasks({ ...published, me: { world: "x" } })).toBeNull();
  expect(
    parseWorldShareTasks({
      ...published,
      hosts: [{ ...published.hosts[0], state: "maybe" }],
    }),
  ).toBeNull();
  expect(parseWorldShareTasks(null)).toBeNull();
});
