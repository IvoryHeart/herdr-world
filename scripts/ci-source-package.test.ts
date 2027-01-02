import { expect, test } from "bun:test";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sourcePackage } from "./ci-source-package";

test("baseline transport builds the exact source tag and retains its launcher and checksum", async () => {
  const root = mkdtempSync(join(tmpdir(), "source-baseline-"));
  const calls: string[][] = [];
  const run = async (
    args: string[],
    cwd?: string,
    env?: any,
    output?: string,
  ) => {
    calls.push(args);
    if (args[0] === "bash") {
      expect(env.HERDR_WORLD_BUILD_VERSION).toBe("0.3.5");
      mkdirSync(join(cwd!, "dist"));
      writeFileSync(
        join(cwd!, "dist/herdr-world-v0.3.5-linux-x64.tar.xz"),
        "native bytes",
      );
      writeFileSync(
        join(cwd!, "dist/herdr-world-v0.3.5-linux-x64.tar.xz.sha256"),
        "abc  archive\n",
      );
    }
    if (output)
      writeFileSync(
        output,
        'url "https://github.com/IvoryHeart/herdr-world/releases/download/v0.3.5/herdr-world-v0.3.5-linux-x64.tar.xz"\nsha256 "abc"\noriginal launcher',
      );
  };
  try {
    await sourcePackage("v0.3.5", "linux-x64", root, run);
    expect(calls[1]?.slice(0, 3)).toEqual(["git", "archive", "v0.3.5"]);
    expect(readFileSync(join(root, "formula.rb"), "utf8")).toContain(
      `file://${root}/herdr-world-v0.3.5-linux-x64.tar.xz`,
    );
    expect(readFileSync(join(root, "formula.rb"), "utf8")).toContain(
      "original launcher",
    );
    expect(
      readFileSync(
        join(root, "herdr-world-v0.3.5-linux-x64.tar.xz.sha256"),
        "utf8",
      ),
    ).toBe("abc  archive\n");
    const count = calls.length;
    await sourcePackage("v0.3.5", "linux-x64", root, run);
    expect(calls).toHaveLength(count);
    await expect(sourcePackage("main", "linux-x64", root, run)).rejects.toThrow(
      "exact release tag",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("only the counted post-publish job fetches public release assets; installs use source/artifacts", () => {
  const workflow = (name: string): any =>
    Bun.YAML.parse(readFileSync(`.github/workflows/${name}.yml`, "utf8"));
  const release = workflow("release");
  const smoke = release.jobs["public-download-smoke"];
  expect(smoke.name).toBe("Public download smoke (counted)");
  expect(smoke.needs).toContain("publish");
  const downloadSteps = smoke.steps.filter((s: any) =>
    s.name.startsWith("Public download: "),
  );
  expect(downloadSteps).toHaveLength(3);
  for (const step of downloadSteps) {
    expect(step.run.match(/curl /g)).toHaveLength(1);
    expect(step.run).not.toContain("--retry");
  }
  expect(release.jobs["publication-status"].needs).toContain(
    "public-download-smoke",
  );
  for (const name of [
    "homebrew-runtime",
    "homebrew-install",
    "release-candidate",
  ]) {
    const text = JSON.stringify(workflow(name));
    expect(text).not.toContain("gh release download");
    expect(text).not.toContain(
      "raw.githubusercontent.com/IvoryHeart/homebrew-tap",
    );
    expect(text).not.toContain("repos/IvoryHeart/homebrew-tap/contents");
  }
  for (const file of [
    "scripts/release-walk/assets.py",
    "scripts/release-channel-upgrade.py",
  ]) {
    const text = readFileSync(file, "utf8");
    expect(text).not.toContain("'release', 'download'");
    expect(text).not.toContain("'repo', 'clone'");
  }
  const tap: any = Bun.YAML.parse(
    readFileSync("scripts/homebrew-tap-workflow.yml", "utf8"),
  );
  expect(JSON.stringify(tap.jobs.ownership.steps)).toContain(
    "ci-source-package.ts",
  );
  expect(
    JSON.stringify(workflow("release-candidate").jobs["homebrew-formula"]),
  ).toContain("scripts/ci-source-package.ts");
});
