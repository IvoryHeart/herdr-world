import { expect, test } from "bun:test";
import { finishNpmInstall } from "./npm-postinstall.mjs";

test("npm automatic setup is global, Linux/macOS only and honors opt-out", () => {
  for (const platform of ["linux", "darwin", "win32"]) {
    for (const global of ["true", "false", undefined]) {
      for (const skip of ["1", undefined]) {
        const calls = [];
        finishNpmInstall({
          platform,
          env: { npm_config_global: global, HERDR_WORLD_NO_SERVICE: skip },
          run: (...args) => {
            calls.push(args);
            return { status: 0 };
          },
        });
        expect(calls.length).toBe(
          platform !== "win32" && global === "true" && skip !== "1" ? 1 : 0,
        );
        if (calls.length)
          expect(calls[0]?.[1]).toEqual([
            expect.stringContaining("herdr-world.mjs"),
            "service",
            "install",
            "--automatic",
          ]);
      }
    }
  }
});

test("npm setup failures retain the installed package and give an exact retry", () => {
  for (const result of [
    { status: 7 },
    { status: null, error: new Error("cannot spawn") },
  ]) {
    const warnings = [];
    finishNpmInstall({
      platform: "linux",
      env: { npm_config_global: "true" },
      run: () => result,
      warn: (line) => warnings.push(line),
    });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("herdr-world service install");
  }
});
