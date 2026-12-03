import { expect, test } from "bun:test";
import { replayTapLockSchedule, tapBoundaries } from "./claude-tap-lock";
import { claudeTapLockFixture } from "../shared/testing/claude-tap-lock-fixture";

for (const boundary of tapBoundaries) {
  for (const stopped of [false, true]) {
    test(`tap paused at ${boundary} (${stopped ? "dead" : "live"}) preserves the newest reading`, () => {
      const commits = replayTapLockSchedule(boundary, stopped).commits;
      expect(commits).toEqual(
        stopped
          ? boundary === "release"
            ? [20, 22, 23, 23]
            : [20, 23, 23]
          : boundary === "acquire"
            ? [20, 23, 23]
            : [20, 22, 23],
      );
    });
    test(`same-window reset at ${boundary} (${stopped ? "dead" : "live"}) replaces the maximum`, () => {
      expect(
        replayTapLockSchedule(boundary, stopped, undefined, true).commits,
      ).toEqual(
        stopped
          ? boundary === "release"
            ? [20, 100, 11, 11]
            : [20, 11, 11]
          : boundary === "acquire"
            ? [20, 11, 11]
            : [20, 100, 11],
      );
    });
  }
}

test("the owner preview histories match actual final-rename schedules", () => {
  for (const scenario of ["live", "dead"] as const)
    expect(
      replayTapLockSchedule("commit", scenario === "dead").commits,
    ).toEqual(claudeTapLockFixture[scenario].commits);
  expect(
    replayTapLockSchedule("commit", false, undefined, true).commits,
  ).toEqual(claudeTapLockFixture.reset.commits);
});
