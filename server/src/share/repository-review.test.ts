import { expect, test } from "bun:test";
import {
  diffLines,
  parseNumstat,
  parseRaw,
  sanitizeDiffLine,
} from "./repository-review";

const A = "a".repeat(40);
const B = "b".repeat(40);
const ZERO = "0".repeat(40);

test("raw changes keep modes, ids and paths with spaces", () => {
  expect(
    parseRaw(
      `:100644 100755 ${A} ${B} M\0a b/c.sh\0:000000 120000 ${ZERO} ${B} A\0link\0:160000 000000 ${A} ${ZERO} D\0vendor/lib\0`,
    ),
  ).toEqual([
    {
      path: "a b/c.sh",
      oldMode: "100644",
      newMode: "100755",
      oldOid: A,
      newOid: B,
    },
    { path: "link", oldMode: null, newMode: "120000", oldOid: null, newOid: B },
    {
      path: "vendor/lib",
      oldMode: "160000",
      newMode: null,
      oldOid: A,
      newOid: null,
    },
  ]);
});

test("line counts and binary marks are read per path", () => {
  const stats = parseNumstat("2\t1\tsrc/a.ts\0-\t-\tlogo.png\0");
  expect(stats.get("src/a.ts")).toEqual({ added: 2, removed: 1 });
  expect(stats.get("logo.png")).toBe("binary");
});

test("a diff drops its header, is cut at the line limit and shows unsafe characters as marks", () => {
  const out = diffLines(
    "diff --git a/f b/f\n--- a/f\n+++ b/f\n@@ -1 +1 @@\n-a\n+b\n+c\n",
    3,
  );
  expect(out).toEqual({ lines: ["@@ -1 +1 @@", "-a", "+b"], cut: true });
  expect(diffLines("Binary files differ\n", 3)).toEqual({
    lines: [],
    cut: false,
  });
  expect(sanitizeDiffLine("+a\u202eb\u001bc\td\u0085")).toBe(
    "+a\ufffdb\ufffdc\td\ufffd",
  );
});
