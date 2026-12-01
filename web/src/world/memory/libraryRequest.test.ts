import { expect, test } from "bun:test";
import { WORLD_VIEW_PATHS } from "../worldViewRouting";
import {
  onLibraryRequest,
  requestLibrary,
  takeLibraryRequest,
  TOWN_PATH,
} from "./libraryRequest";

test("the Library switches to Town's own address", () => {
  expect(TOWN_PATH).toBe(WORLD_VIEW_PATHS.town);
});

test("a request waits for Town, is taken once, and the latest wins", () => {
  const heard: string[] = [];
  const stop = onLibraryRequest(() => heard.push("asked"));
  requestLibrary({ connectionId: "c1", agentId: "a1" });
  requestLibrary({ connectionId: "c2", workspaceId: "w2" });
  expect(heard).toEqual(["asked", "asked"]);
  expect(takeLibraryRequest()).toEqual({
    connectionId: "c2",
    workspaceId: "w2",
  });
  expect(takeLibraryRequest()).toBeNull();
  stop();
  requestLibrary({});
  expect(heard).toHaveLength(2);
  expect(takeLibraryRequest()).toEqual({});
});
