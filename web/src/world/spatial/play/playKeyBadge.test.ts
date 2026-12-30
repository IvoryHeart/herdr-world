import { expect, test } from "bun:test";
import { playKeyBadge } from "./playKeyBadge";

test("a button's key label is short enough to stand beside the next one", () => {
  expect(playKeyBadge("Shift+Left")).toBe("⇧←");
  expect(playKeyBadge("Shift+Right")).toBe("⇧→");
  expect(playKeyBadge("0")).toBe("0");
  // Keys with longer names, a remapped chord say, are written out.
  expect(playKeyBadge("Ctrl+K")).toBe("Ctrl+K");
  expect(playKeyBadge("G 2")).toBe("G 2");
});
