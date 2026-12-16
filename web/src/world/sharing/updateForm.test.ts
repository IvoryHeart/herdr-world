import { expect, test } from "bun:test";
import {
  checkUpdate,
  EMPTY_UPDATE_DRAFT,
  toUpdateRequest,
  updateFields,
} from "./updateForm";

const draft = (patch: Partial<typeof EMPTY_UPDATE_DRAFT>) => ({
  ...EMPTY_UPDATE_DRAFT,
  ...patch,
});

test("each direction and kind asks for its own fields", () => {
  const labels = (direction: "push" | "pull", kind: "repository" | "file") =>
    updateFields(direction, kind).map((field) => field.label);
  expect(labels("push", "repository")).toEqual(["Repository path", "Branch"]);
  expect(labels("push", "file")).toEqual(["File path"]);
  expect(labels("pull", "repository")).toEqual([
    "Repository folder in the container",
    "Branch",
    "Local repository path",
  ]);
  expect(labels("pull", "file")).toEqual([
    "File name in the container",
    "Local folder",
  ]);
});

test("blank fields are quiet until touched, then name what is missing", () => {
  expect(checkUpdate("pull", "repository", draft({}), false)).toEqual({});
  const problems = checkUpdate("pull", "repository", draft({}), true);
  expect(Object.keys(problems).sort()).toEqual(["branch", "local", "shared"]);
});

test("a path, a branch and a container name are each checked", () => {
  const problems = checkUpdate(
    "pull",
    "repository",
    draft({ local: "app", branch: "a b", shared: "../app" }),
    false,
  );
  expect(problems.local).toContain("starting with /");
  expect(problems.branch).toContain("no spaces");
  expect(problems.shared).toContain("plain name");
  expect(
    checkUpdate(
      "pull",
      "file",
      draft({ shared: "x".repeat(101), local: "/a" }),
      false,
    ).shared,
  ).toContain("at most 100");
});

test("a field the kind does not ask for is not checked", () => {
  expect(
    checkUpdate(
      "push",
      "file",
      draft({ local: "/home/example/a", branch: "a b" }),
      true,
    ),
  ).toEqual({});
});

test("the request is built in the service's own shape, trimmed", () => {
  const typed = draft({
    local: " /home/example/app ",
    branch: " main ",
    shared: " app ",
  });
  expect(toUpdateRequest("push", "repository", typed)).toEqual({
    direction: "push",
    item: { kind: "repository", path: "/home/example/app", branch: "main" },
  });
  expect(toUpdateRequest("push", "file", typed)).toEqual({
    direction: "push",
    item: { kind: "file", path: "/home/example/app" },
  });
  expect(toUpdateRequest("pull", "repository", typed)).toEqual({
    direction: "pull",
    item: {
      kind: "repository",
      folder: "app",
      branch: "main",
      path: "/home/example/app",
    },
  });
  expect(toUpdateRequest("pull", "file", typed)).toEqual({
    direction: "pull",
    item: { kind: "file", name: "app", folder: "/home/example/app" },
  });
});
