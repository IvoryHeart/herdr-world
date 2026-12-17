import { expect, test } from "bun:test";
import { plainError } from "./plainErrors";

test("a known code reads as a plain sentence", () => {
  expect(plainError("plugin_not_found: plugin not found")).toEqual({
    text: "That plugin is not installed on this host.",
    hidden: true,
  });
});

test("an unknown code is dropped and its message made a sentence", () => {
  expect(plainError("workspace_gone: workspace was closed")).toEqual({
    text: "Workspace was closed.",
    hidden: true,
  });
});

test("known upload reasons read as plain sentences", () => {
  expect(plainError("connection changed during upload").text).toBe(
    "The connection changed.",
  );
  expect(plainError("Upload target changed during upload").text).toBe(
    "The window it was for changed.",
  );
  expect(plainError("Upload failed: network error").text).toBe(
    "The network dropped.",
  );
});

test("text that is already plain is unchanged", () => {
  expect(plainError("The disk is full.")).toEqual({
    text: "The disk is full.",
    hidden: false,
  });
  expect(plainError("Disk full")).toEqual({
    text: "Disk full.",
    hidden: false,
  });
});
