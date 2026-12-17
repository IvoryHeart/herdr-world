import { expect, test } from "bun:test";
import { roomMarks, roomMarksShown } from "./roomMarks";

test("a room's label keeps only the marks that need attention by default, every desk when chosen, in desk order (owner try 5, item 14)", () => {
  const desks = ["working", null, "ask", "done", "blocked", null, "fuel"];
  expect(roomMarksShown(desks, "attention")).toEqual([
    "ask",
    "done",
    "blocked",
    "fuel",
  ]);
  expect(roomMarksShown(desks, "all")).toEqual(desks);
  expect(roomMarksShown(["working", null], "attention")).toEqual([]);
  expect(roomMarks(undefined)).toBe("attention");
  expect(roomMarks("all")).toBe("all");
});
