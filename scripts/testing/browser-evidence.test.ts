import { afterEach, expect, test } from "bun:test";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  EVIDENCE_LIMITS,
  evidenceDirectory,
  evidenceFile,
  evidenceScore,
  evidenceStore,
  keepAbandonedBrowserEvidence,
  keepBrowserEvidence,
  type StagedEvidence,
} from "./browser-evidence";

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0))
    rmSync(folder, { recursive: true, force: true });
});

function store() {
  const output = mkdtempSync(join(tmpdir(), "browser-evidence-"));
  folders.push(output);
  const staging = join(output, ".staging-test");
  return { output, staging, store: evidenceStore(output, staging) };
}

const evidence = (
  file: string | undefined,
  overrides: Partial<StagedEvidence> = {},
): StagedEvidence => ({
  file,
  url: "http://127.0.0.1/fixture",
  page: JSON.stringify({ result: null }),
  console: { dropped: 0, entries: [] },
  verdict: 0,
  ...overrides,
});

const kept = (output: string, file: string) =>
  readdirSync(join(output, file.replace(/[^\w.-]+/g, "_")), {
    withFileTypes: true,
  })
    .filter((item) => item.isDirectory())
    .map((item) => item.name)
    .sort();

test("only the configured folder enables evidence and only test files are named", () => {
  expect(evidenceDirectory({})).toBeUndefined();
  expect(evidenceDirectory({ HERDR_BROWSER_EVIDENCE_DIR: "" })).toBeUndefined();
  expect(
    evidenceDirectory({ HERDR_BROWSER_EVIDENCE_DIR: "out/evidence" }),
  ).toBe("out/evidence");
  expect(evidenceFile("/checkout/web/src/a.browser.test.ts", "/checkout")).toBe(
    "web/src/a.browser.test.ts",
  );
  expect(
    evidenceFile("/checkout/scripts/run-tests.ts", "/checkout"),
  ).toBeUndefined();
  expect(evidenceFile("/elsewhere/a.test.ts", "/checkout")).toBeUndefined();
});

test("a context that points at the failure ranks first", () => {
  expect(evidenceScore(evidence("a.test.ts", { verdict: 1 }))).toBe(3);
  expect(
    evidenceScore(
      evidence("a.test.ts", {
        page: JSON.stringify({ result: '["tooltip never appeared"]' }),
      }),
    ),
  ).toBe(2);
  for (const quiet of ["[]", "{}", "null", ""])
    expect(
      evidenceScore(
        evidence("a.test.ts", { page: JSON.stringify({ result: quiet }) }),
      ),
    ).toBe(0);
  expect(
    evidenceScore(
      evidence("a.test.ts", {
        console: {
          dropped: 0,
          entries: [{ at: 1, kind: "exception", text: "x" }],
        },
      }),
    ),
  ).toBe(1);
  expect(evidenceScore(evidence("a.test.ts", { page: "{not json" }))).toBe(0);
});

test("a failed file keeps its failing contexts first, within the per-file bound, and names its cases", () => {
  const { output, staging, store: evidence_ } = store();
  const file = "web/src/a.browser.test.ts";
  const total = EVIDENCE_LIMITS.entriesPerFile + 3;
  for (let i = 1; i <= total; i++)
    evidence_.stage(
      `context-${i}`,
      evidence(file, { verdict: i === 2 ? 1 : 0, screenshot: "AAAA" }),
    );
  evidence_.stage("other", evidence("web/src/b.browser.test.ts"));

  expect(evidence_.keep(file, ["case one", "x".repeat(900)])).toBe(
    EVIDENCE_LIMITS.entriesPerFile,
  );
  const names = kept(output, file);
  expect(names).toHaveLength(EVIDENCE_LIMITS.entriesPerFile);
  // The abandoned context survives although it is one of the oldest.
  expect(names).toContain("00002-context-2");
  expect(names).not.toContain("00001-context-1");
  const entry = join(output, "web_src_a.browser.test.ts", "00002-context-2");
  expect(existsSync(join(entry, "screenshot.jpg"))).toBe(true);
  expect(
    JSON.parse(readFileSync(join(entry, "evidence.json"), "utf8")),
  ).toMatchObject({ file, verdict: 1, page: { result: null } });
  const cases = readFileSync(
    join(output, "web_src_a.browser.test.ts", "failed-cases.txt"),
    "utf8",
  ).split("\n");
  expect(cases[0]).toBe("case one");
  expect(cases[1]).toHaveLength(500);
  // The other file's context stays staged and is deleted with the session.
  expect(existsSync(join(output, "web_src_b.browser.test.ts"))).toBe(false);
  evidence_.discard();
  expect(existsSync(staging)).toBe(false);
  expect(kept(output, file)).toHaveLength(EVIDENCE_LIMITS.entriesPerFile);
});

test("the per-file bound is shared by every session writing to one folder", () => {
  const { output, store: first } = store();
  const second = evidenceStore(output, join(output, ".staging-second"));
  const file = "web/src/a.browser.test.ts";
  for (let i = 0; i < EVIDENCE_LIMITS.entriesPerFile - 1; i++)
    first.stage(`first-${i}`, evidence(file));
  first.keep(file);
  second.stage("second-1", evidence(file));
  second.stage("second-2", evidence(file));
  expect(second.keep(file)).toBe(1);
  expect(kept(output, file)).toHaveLength(EVIDENCE_LIMITS.entriesPerFile);
});

test("a context closing after its file failed is kept straight away; after discard nothing is written", () => {
  const { output, staging, store: evidence_ } = store();
  const file = "web/src/a.browser.test.ts";
  expect(evidence_.stage("late", evidence(file, { verdict: 1 }), true)).toBe(
    true,
  );
  expect(kept(output, file)).toEqual(["00001-late"]);
  evidence_.discard();
  expect(evidence_.stage("later", evidence(file), true)).toBe(false);
  expect(existsSync(staging)).toBe(false);
  expect(kept(output, file)).toEqual(["00001-late"]);
});

test("a run that named no failed case keeps every abandoned context, whatever file opened it", () => {
  const { output, store: evidence_ } = store();
  evidence_.stage("passed", evidence("web/src/a.browser.test.ts"));
  evidence_.stage(
    "hung",
    evidence("web/src/a.browser.test.ts", { verdict: 1 }),
  );
  evidence_.stage(
    "other",
    evidence("web/src/b.browser.test.ts", { verdict: 1 }),
  );
  evidence_.stage("nameless", evidence(undefined, { verdict: 124 }));
  expect(evidence_.keepAbandoned("web/src/ exited 124")).toBe(3);
  expect(kept(output, "web/src/a.browser.test.ts")).toEqual(["00002-hung"]);
  expect(kept(output, "web/src/b.browser.test.ts")).toEqual(["00003-other"]);
  expect(kept(output, "unknown-file")).toEqual(["00004-nameless"]);
  expect(readFileSync(join(output, "abandoned-runs.txt"), "utf8")).toBe(
    "web/src/ exited 124\n",
  );
  // A context its case closed normally is still deleted with the session.
  evidence_.discard();
  expect(kept(output, "web/src/a.browser.test.ts")).toEqual(["00002-hung"]);
});

test("the byte bound stops keeping and says so", () => {
  const { output, store: evidence_ } = store();
  const big = Buffer.alloc(EVIDENCE_LIMITS.totalBytes / 2 + 1).toString(
    "base64",
  );
  evidence_.stage("one", evidence("a.test.ts", { screenshot: big }));
  evidence_.stage("two", evidence("b.test.ts", { screenshot: big }));
  evidence_.stage("three", evidence("c.test.ts"));
  expect(evidence_.keep("a.test.ts")).toBe(1);
  expect(evidence_.keep("b.test.ts")).toBe(0);
  expect(evidence_.keep("c.test.ts")).toBe(0);
  expect(readFileSync(join(output, "LIMIT.txt"), "utf8")).toContain(
    String(EVIDENCE_LIMITS.totalBytes),
  );
  expect(existsSync(join(output, "b.test.ts"))).toBe(false);
});

test("keeping evidence without a session or folder does nothing and never throws", async () => {
  expect(await keepBrowserEvidence("a.test.ts", [], {})).toBe(0);
  expect(await keepAbandonedBrowserEvidence("a.test.ts exited 124", {})).toBe(
    0,
  );
  expect(
    await keepAbandonedBrowserEvidence("a.test.ts exited 124", {
      HERDR_TEST_BROWSER: "http://127.0.0.1:1/",
      HERDR_TEST_BROWSER_TOKEN: "synthetic",
      HERDR_BROWSER_EVIDENCE_DIR: "unused",
    }),
  ).toBe(0);
  expect(
    await keepBrowserEvidence("a.test.ts", [], {
      HERDR_TEST_BROWSER: "http://127.0.0.1:1/",
      HERDR_TEST_BROWSER_TOKEN: "synthetic",
    }),
  ).toBe(0);
  expect(
    await keepBrowserEvidence("a.test.ts", [], {
      HERDR_TEST_BROWSER: "http://127.0.0.1:1/",
      HERDR_TEST_BROWSER_TOKEN: "synthetic",
      HERDR_BROWSER_EVIDENCE_DIR: "unused",
    }),
  ).toBe(0);
});
