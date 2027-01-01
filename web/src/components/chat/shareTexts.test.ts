import { describe, expect, test } from "bun:test";
import { holdSharedText, keepSharedText, sharedText } from "./shareTexts";

const keep = (prefix: string, count: number) => {
  for (let n = 0; n < count; n++) keepSharedText(`${prefix}-${n}`, `text ${n}`);
};

describe("shared texts", () => {
  test("keeps the newest twelve texts nothing holds", () => {
    keep("free", 13);
    expect(sharedText("free-0")).toBeUndefined();
    expect(sharedText("free-1")).toBe("text 1");
    expect(sharedText("free-12")).toBe("text 12");
  });

  test("a held text outlives later reads while Chat shows it", () => {
    const release = holdSharedText("held-0");
    keepSharedText("held-0", "the report");
    keep("later", 20);
    expect(sharedText("held-0")).toBe("the report");
    expect(sharedText("later-19")).toBe("text 19");
    expect(sharedText("later-8")).toBe("text 8");
    expect(sharedText("later-7")).toBeUndefined();
    release();
    keepSharedText("after", "next");
    expect(sharedText("held-0")).toBeUndefined();
  });

  test("a hold placed before the read keeps it; holds count per viewer", () => {
    const card = holdSharedText("both");
    const viewer = holdSharedText("both");
    keepSharedText("both", "kept");
    keep("churn", 14);
    viewer();
    viewer();
    keep("again", 14);
    expect(sharedText("both")).toBe("kept");
    card();
    expect(sharedText("both")).toBeUndefined();
  });
});
