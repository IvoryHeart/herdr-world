import { expect, test } from "bun:test";
import { repoSettingsKey, type GuiSettings } from "../config/gui-settings";
import { resolveRepoSettingsKey } from "./settings-key";

test("linked checkouts share a qualified common directory and retain existing checkout settings", async () => {
  for (const host of [undefined, "build.example.org"]) {
    const common = repoSettingsKey("/repo/.git", host, "first");
    const legacy = repoSettingsKey("/linked", host, "first");
    const settings = { repositories: {} } as GuiSettings;
    const resolve = () =>
      resolveRepoSettingsKey(
        { cwd: "/linked" },
        host,
        "first",
        settings,
        async (argv) => {
          expect(argv[0]).toBe(host ? "ssh" : "git");
          expect(argv.join(" ")).toContain("--git-common-dir");
          return { code: 0, stdout: "/repo/.git\n", stderr: "" };
        },
      );
    expect(await resolve()).toBe(common);
    settings.repositories[legacy] = { worktree_directory: "/existing" };
    expect(await resolve()).toBe(legacy);
    settings.repositories[common] = { worktree_directory: "/shared" };
    expect(await resolve()).toBe(common);
  }
});

test("a failed lookup cannot re-enable hooks disabled at the common key", async () => {
  const settings = {
    repositories: {
      [repoSettingsKey("/repo/.git", undefined, "one")]: {
        worktree_hooks_enabled: false,
      },
    },
  } as GuiSettings;
  await expect(
    resolveRepoSettingsKey(
      { cwd: "/linked" },
      undefined,
      "one",
      settings,
      async () => ({ code: 1, stdout: "", stderr: "failed" }),
    ),
  ).rejects.toThrow("common directory");
});
