import { expect, test } from "bun:test";
import { MAX_COMPARED_LINES, textChange } from "./text-change";

const bytes = (text: string) => new TextEncoder().encode(text);

test("a text change counts added and removed lines and shows them in order", () => {
  const change = textChange(bytes("a\nb\nc\nd\n"), bytes("a\nB\nc\nd\ne\n"));
  expect(change).toEqual({
    added: 2,
    removed: 1,
    lines: ["- b", "+ B", "+ e"],
    truncated: false,
  });
  expect(textChange(bytes(""), bytes("one\ntwo"))).toEqual({
    added: 2,
    removed: 0,
    lines: ["+ one", "+ two"],
    truncated: false,
  });
});

test("binary or non-UTF-8 content has no summary", () => {
  expect(textChange(bytes("a\n"), new Uint8Array([1, 0, 2]))).toBeNull();
  expect(
    textChange(new Uint8Array([0xff, 0xfe, 0x41]), bytes("a\n")),
  ).toBeNull();
});

test("the summary is bounded in lines shown and line length", () => {
  const many = Array.from({ length: 100 }, (_, i) => `line ${i}`).join("\n");
  const change = textChange(bytes(""), bytes(`${"x".repeat(500)}\n${many}`));
  expect(change?.added).toBe(101);
  expect(change?.lines).toHaveLength(40);
  expect(change?.truncated).toBe(true);
  expect(change?.lines[0]).toBe(`+ ${"x".repeat(200)}…`);
});

test("a large rewrite is still a correct summary without matching every pair", () => {
  const before = Array.from({ length: 1500 }, (_, i) => `old ${i}`).join("\n");
  const after = Array.from({ length: 1500 }, (_, i) => `new ${i}`).join("\n");
  const change = textChange(
    bytes(`same\n${before}\nend\n`),
    bytes(`same\n${after}\nend\n`),
  );
  expect(change).toMatchObject({ added: 1500, removed: 1500, truncated: true });
});

test("a dense one-sided file is counted in one pass, with only the lines shown kept", () => {
  // Millions of very short lines, well below the transfer limit.
  const lines = 4_000_000;
  const dense = bytes("a\n".repeat(lines));
  const added = textChange(bytes(""), dense);
  expect(added).toEqual({
    added: lines,
    removed: 0,
    lines: Array.from({ length: 40 }, () => "+ a"),
    truncated: true,
  });
  const removed = textChange(dense, bytes(""));
  expect(removed).toMatchObject({ added: 0, removed: lines, truncated: true });
  expect(removed?.lines).toHaveLength(40);
});

test("two dense sides past the comparing limit give an explicit size-only result, not a guess", () => {
  const before = bytes("a\n".repeat(MAX_COMPARED_LINES + 1));
  const after = bytes("b\n".repeat(3_000_000));
  expect(textChange(before, after)).toEqual({
    added: 0,
    removed: 0,
    lines: [],
    truncated: false,
    too_large: true,
  });
  // At the limit, both sides are still compared and counted exactly.
  const at = Array.from({ length: MAX_COMPARED_LINES }, (_, i) => `${i}`);
  const changed = [...at];
  changed[10] = "changed";
  const exact = textChange(
    bytes(`${at.join("\n")}\n`),
    bytes(`${changed.join("\n")}\n`),
  );
  expect(exact).toEqual({
    added: 1,
    removed: 1,
    lines: ["- 10", "+ changed"],
    truncated: false,
  });
});
