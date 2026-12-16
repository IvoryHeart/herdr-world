import { expect, test } from "bun:test";
import type { ChangeReview } from "../../../../shared/shareReview";
import { repositoryChange } from "./sharing.fixture";
import { parseUpdateApplied, parseUpdatePreview } from "./updateReply";

const REPO_ITEM = {
  kind: "repository",
  path: "/home/example/app",
  branch: "main",
} as const;
const WIRE_CHANGE = {
  kind: "repository",
  branch: "main",
  ref: "refs/heads/main",
  from: repositoryChange.kind === "repository" ? repositoryChange.from : null,
  to: repositoryChange.kind === "repository" ? repositoryChange.to : "",
  commits: 2,
  files: ["src/app.ts", "README.md"],
  files_total: 2,
};
const EXPECTED = {
  old_commit: "1111111111111111111111111111111111111111",
  new_commit: "2222222222222222222222222222222222222222",
};
const refused = /not understood/;

test("a ready repository preview keeps its change and the values to send back", () => {
  const preview = parseUpdatePreview(
    {
      container: "box",
      preview: {
        item: REPO_ITEM,
        status: "ready",
        change: WIRE_CHANGE,
        expected: EXPECTED,
      },
    },
    "push",
  );
  expect(preview.status).toBe("ready");
  expect(preview.change).toEqual(repositoryChange);
  expect(preview.expected).toEqual(EXPECTED);
  expect(preview.request).toEqual({ direction: "push", item: REPO_ITEM });
});

test("a file preview reads sizes, a missing local file as null and its line summary", () => {
  const preview = parseUpdatePreview(
    {
      preview: {
        item: { kind: "file", name: "notes.txt", folder: "/home/example/in" },
        status: "ready",
        change: {
          kind: "file",
          size_before: null,
          size_after: 12,
          differs: true,
          text: { added: 1, removed: 0, lines: ["+ hello"], truncated: false },
        },
        expected: { sha256: "a".repeat(64) },
      },
    },
    "pull",
  );
  expect(preview.change).toEqual({
    kind: "file",
    sizeBefore: null,
    sizeAfter: 12,
    differs: true,
    text: {
      added: 1,
      removed: 0,
      lines: ["+ hello"],
      truncated: false,
      tooLarge: false,
    },
  });
  expect(preview.request.item).toEqual({
    kind: "file",
    name: "notes.txt",
    folder: "/home/example/in",
  });
});

test("a refused preview carries the service's sentence and no expected values", () => {
  const preview = parseUpdatePreview(
    {
      preview: {
        item: REPO_ITEM,
        status: "refused",
        reason: "The container's branch is ahead: pull first.",
      },
    },
    "push",
  );
  expect(preview).toEqual({
    request: { direction: "push", item: REPO_ITEM },
    status: "refused",
    reason: "The container's branch is ahead: pull first.",
  });
});

test("an apply reply reads the outcome, its destination and whether history took it", () => {
  const applied = parseUpdateApplied(
    {
      container: "box",
      result: {
        item: REPO_ITEM,
        status: "done",
        change: WIRE_CHANGE,
        destination: "/workspace/app",
      },
      history_recorded: false,
    },
    "push",
  );
  expect(applied.historyRecorded).toBe(false);
  expect(applied.outcome.status).toBe("done");
  expect(applied.outcome.destination).toBe("/workspace/app");
});

test("replies that are not the expected shape are refused in a plain sentence", () => {
  const ready = { item: REPO_ITEM, status: "ready", expected: EXPECTED };
  expect(() => parseUpdatePreview(null, "push")).toThrow(refused);
  expect(() => parseUpdatePreview({ preview: [] }, "push")).toThrow(refused);
  // A ready preview without its values could not be applied safely.
  expect(() =>
    parseUpdatePreview(
      { preview: { item: REPO_ITEM, status: "ready" } },
      "push",
    ),
  ).toThrow(refused);
  expect(() =>
    parseUpdatePreview({ preview: { ...ready, status: "maybe" } }, "push"),
  ).toThrow(refused);
  expect(() =>
    parseUpdatePreview({ preview: { ...ready, item: { kind: "x" } } }, "push"),
  ).toThrow(refused);
  expect(() =>
    parseUpdatePreview(
      { preview: { ...ready, change: { ...WIRE_CHANGE, commits: -1 } } },
      "push",
    ),
  ).toThrow(refused);
  expect(() =>
    parseUpdatePreview(
      { preview: { ...ready, expected: { old_commit: 5 } } },
      "push",
    ),
  ).toThrow(refused);
  expect(() =>
    parseUpdateApplied({ result: { item: REPO_ITEM, status: "done" } }, "push"),
  ).toThrow(refused);
  expect(() =>
    parseUpdateApplied(
      { result: { item: REPO_ITEM, status: "moved" }, history_recorded: true },
      "push",
    ),
  ).toThrow(refused);
});

test("a pull preview keeps each file's diff, flags and notes", () => {
  const wire: ChangeReview = {
    entries: [
      {
        path: ".github/workflows/ci.yml",
        change: "added",
        old_mode: null,
        new_mode: "100755",
        flags: [
          { kind: "executable", label: "an executable file" },
          { kind: "auto", label: "a CI workflow" },
        ],
        binary: false,
        added: 2,
        removed: 0,
        diff: ["@@ -0,0 +1,2 @@", "+run: ./deploy.sh", "+echo hi"],
        note: null,
      },
      {
        path: "assets/logo.png",
        change: "modified",
        old_mode: "100644",
        new_mode: "100644",
        flags: [],
        binary: true,
        added: null,
        removed: null,
        diff: null,
        note: "binary",
      },
    ],
    total: 2,
    commits: 3,
    intermediate: [
      {
        path: ".vscode/tasks.json",
        flags: [
          {
            kind: "auto",
            label: "editor or container settings the tool applies by itself",
          },
        ],
      },
    ],
    intermediate_total: 1,
    attention: ["Executable (new, or made executable): 1 file."],
    confirm: ["1 changed file is flagged above."],
  };
  const preview = parseUpdatePreview(
    {
      preview: {
        item: {
          kind: "repository",
          folder: "app",
          branch: "main",
          path: "/home/example/app",
        },
        status: "ready",
        change: { ...WIRE_CHANGE, review: wire },
        expected: EXPECTED,
      },
    },
    "pull",
  );
  const change = preview.change;
  if (change?.kind !== "repository") throw new Error("repository");
  expect(change.review).toEqual(wire);
  expect(() =>
    parseUpdatePreview(
      {
        preview: {
          item: {
            kind: "repository",
            folder: "app",
            branch: "main",
            path: "/home/example/app",
          },
          status: "ready",
          change: {
            ...WIRE_CHANGE,
            review: {
              ...wire,
              entries: [{ ...wire.entries[0], note: "weird" }],
            },
          },
          expected: EXPECTED,
        },
      },
      "pull",
    ),
  ).toThrow(refused);
});
