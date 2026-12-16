import { expect, test } from "bun:test";
import { checkShare, EMPTY_DRAFT } from "./shareForm";
import { KEY } from "./sharing.fixture";

const valid = { ...EMPTY_DRAFT, shareId: "pair-box", keys: `${KEY}\n` };

test("a blank form is not a problem until the person tries to start", () => {
  const quiet = checkShare(EMPTY_DRAFT, false);
  expect(quiet.ok === false && quiet.problems).toEqual({ limits: {} });
  const started = checkShare(EMPTY_DRAFT, true);
  expect(started.ok === false && started.problems.shareId).toBe(
    "Name the share.",
  );
  // The keys are extras: World logs in with its own.
  expect(started.ok === false && started.problems.keys).toBeUndefined();
});

test("a share with no extra keys starts with none", () => {
  expect(checkShare({ ...valid, keys: "" }, true)).toEqual({
    ok: true,
    share: { shareId: "pair-box", logins: [], limits: {}, network: "none" },
  });
});

test("a valid draft becomes the start request, limits only when typed", () => {
  const checked = checkShare({ ...valid, memoryMb: "1024", cpus: "0.5" }, true);
  expect(checked).toEqual({
    ok: true,
    share: {
      shareId: "pair-box",
      logins: [KEY],
      limits: { memoryMb: 1024, cpus: 0.5 },
      network: "none",
    },
  });
});

test("the share name must be a slug as the service requires", () => {
  for (const bad of ["Pair", "-box", "a b", "x".repeat(41)]) {
    const checked = checkShare({ ...valid, shareId: bad }, false);
    expect(checked.ok).toBe(false);
  }
});

test("each key line is checked and the bad line is named", () => {
  const checked = checkShare(
    { ...valid, keys: `${KEY}\nssh-rsa AAAAB3 nope` },
    false,
  );
  expect(checked.ok === false && checked.problems.keys).toContain("Line 2");
  const many = checkShare(
    { ...valid, keys: Array(9).fill(KEY).join("\n") },
    false,
  );
  expect(many.ok === false && many.problems.keys).toContain("at most 8");
});

test("limits outside the service's bounds or not numbers are refused", () => {
  const checked = checkShare(
    { ...valid, memoryMb: "100", cpus: "lots", pids: "64.5" },
    false,
  );
  expect(checked.ok === false && checked.problems.limits).toEqual({
    memoryMb: "Use a value from 512 to 16384.",
    cpus: "Use a number.",
    pids: "Use a whole number.",
  });
});
