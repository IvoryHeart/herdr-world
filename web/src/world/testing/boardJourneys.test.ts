import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  boardJourneys,
  boardJourneyParts,
  scenariosForBoardPart,
} from "./boardJourneys";

test("every independent Board scenario has exactly one bounded registered file owner", () => {
  const directory = join(import.meta.dir, "..");
  const registrations = [
    ...new Bun.Glob("BoardView*.test.ts").scanSync({ cwd: directory }),
  ].flatMap((file) =>
    [
      ...readFileSync(join(directory, file), "utf8").matchAll(
        /registerBoardJourney\("(\w+)"\)/g,
      ),
    ].map((match) => match[1]!),
  );
  expect(registrations.sort()).toEqual(Object.keys(boardJourneyParts).sort());
  const owned = registrations.flatMap((part) =>
    scenariosForBoardPart(part as keyof typeof boardJourneyParts),
  );
  expect([...owned].sort()).toEqual(Object.values(boardJourneys).flat().sort());
  expect(new Set(owned).size).toBe(owned.length);
  for (const part of registrations) {
    const names = scenariosForBoardPart(part as keyof typeof boardJourneyParts);
    expect(names.length).toBeGreaterThan(0);
    expect(names.length).toBeLessThanOrEqual(4);
  }
});

test("native capture controls have one registered owner and at most two scenarios per file", async () => {
  const { CAPTURE_CASES } = await import("./captureCases");
  const directory = join(import.meta.dir, "..");
  const registrations = [
    ...new Bun.Glob("BoardView*.test.ts").scanSync({ cwd: directory }),
  ].flatMap((file) =>
    [
      ...readFileSync(join(directory, file), "utf8").matchAll(
        /registerCaptureReadinessTests\("(\w+)"\)/g,
      ),
    ].map((match) => match[1]!),
  );
  expect(registrations.sort()).toEqual(Object.keys(CAPTURE_CASES).sort());
  const cases: string[] = Object.values(CAPTURE_CASES).flat();
  expect([...cases].sort()).toEqual(
    [
      "assets",
      "materialization",
      "board",
      "desk",
      "background",
      "revision",
      "recovery",
      "clock",
    ].sort(),
  );
  expect(new Set(cases).size).toBe(cases.length);
  for (const scenarios of Object.values(CAPTURE_CASES))
    expect(scenarios.length).toBe(2);
});
