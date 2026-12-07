import { expect, test } from "bun:test";
import { textChange } from "./text-change";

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
