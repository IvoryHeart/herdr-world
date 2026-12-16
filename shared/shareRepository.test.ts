import { expect, test } from "bun:test";
import { shareRepositoryName } from "./shareRepository";

test("a repository name is a plain folder under /workspace that the container does not use itself", () => {
  expect(shareRepositoryName("app")).toBe("app");
  expect(shareRepositoryName("my-app_2.0")).toBe("my-app_2.0");
  for (const bad of [
    "",
    "..",
    ".git",
    ".hidden",
    "a/b",
    "a b",
    "home",
    "ssh",
    "tasks",
    "state",
    "x".repeat(101),
    5,
  ])
    expect(shareRepositoryName(bad)).toBeNull();
});
