import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

const root = new URL("../", import.meta.url);

test("workspaces share one lockfile and root development tooling", () => {
  const requireRoot = createRequire(new URL("package.json", root));
  const manifest = requireRoot("./package.json");
  const lock = Bun.JSONC.parse(
    readFileSync(new URL("bun.lock", root), "utf8"),
  ) as { workspaces: Record<string, unknown> };
  expect(manifest.workspaces).toEqual(["web", "server"]);
  expect(Object.keys(lock.workspaces).sort()).toEqual(["", "server", "web"]);
  for (const workspace of manifest.workspaces) {
    const requireWorkspace = createRequire(
      new URL(`${workspace}/package.json`, root),
    );
    const child = requireWorkspace("./package.json");
    for (const lockfile of [
      "bun.lock",
      "bun.lockb",
      "package-lock.json",
      "yarn.lock",
      "pnpm-lock.yaml",
    ]) {
      expect(existsSync(new URL(`${workspace}/${lockfile}`, root))).toBe(false);
    }
    for (const tool of ["typescript", "bun-types"]) {
      expect(manifest.devDependencies[tool]).toBeDefined();
      expect(child.devDependencies?.[tool]).toBeUndefined();
      expect(child.dependencies?.[tool]).toBeUndefined();
      expect(requireWorkspace.resolve(`${tool}/package.json`)).toBe(
        requireRoot.resolve(`${tool}/package.json`),
      );
    }
  }
});

test("development bridge and Vite proxies stay off the production port", async () => {
  const requireRoot = createRequire(new URL("package.json", root));
  const { scripts } = requireRoot("./server/package.json");
  expect(scripts.dev).toBe(
    "HOST=127.0.0.1 PORT=8788 bun run --hot src/index.ts",
  );
  expect(scripts.start).toBe("bun run src/index.ts");

  const { default: configFor } = await import("../web/vite.config");
  // The config depends on the mode (development tools are dev-only).
  const config = await configFor({
    mode: "development",
    command: "serve",
    isPreview: false,
    isSsrBuild: false,
  });
  for (const path of ["/api", "/ws", "/login"]) {
    expect(config.server?.proxy?.[path]).toMatchObject({
      target: "http://127.0.0.1:8788",
    });
  }
  expect(config.server?.proxy?.["/ws"]).toMatchObject({ ws: true });
});

test("CI and release jobs install once from the workspace root", () => {
  for (const file of [
    "ci.yml",
    "release-pr.yml",
    "release.yml",
    "world-browser.yml",
    "behavioral-verification.yml",
    "installer-upgrade.yml",
    "release-walk.yml",
    "dependency-security.yml",
  ]) {
    const workflow = Bun.YAML.parse(
      readFileSync(new URL(`.github/workflows/${file}`, root), "utf8"),
    ) as {
      jobs: Record<
        string,
        {
          uses?: string;
          steps?: { run?: string; "working-directory"?: string }[];
        }
      >;
    };
    for (const [name, job] of Object.entries(workflow.jobs)) {
      if (job.uses) {
        expect([
          "./.github/workflows/world-browser.yml",
          "./.github/workflows/behavioral-verification.yml",
          "./.github/workflows/installer-upgrade.yml",
          "./.github/workflows/release-walk.yml",
          "./.github/workflows/release-candidate.yml",
          // Posts the published release to Discord; installs nothing.
          "./.github/workflows/discord-release.yml",
        ]).toContain(job.uses);
        expect(job.steps).toBeUndefined();
        continue;
      }
      const installs = job.steps!.filter((step) =>
        step.run?.includes("bun install"),
      );
      if (file === "ci.yml" && name === "browser-diagnostics") {
        expect(installs).toHaveLength(2);
        expect(installs.map((step) => step.run)).toEqual([
          "bun install --frozen-lockfile",
          "bun install --frozen-lockfile",
        ]);
        expect(installs.map((step) => step["working-directory"])).toEqual([
          undefined,
          ".agents/worktrees/browser-baseline",
        ]);
        continue;
      }
      // Native Windows installer/compatibility tests use only Bun and Node builtins.
      const noBunInstall =
        file === "release-pr.yml" ||
        (file === "dependency-security.yml" && name === "queue") ||
        (["installer-upgrade.yml", "release-walk.yml"].includes(file) &&
          name === "baseline") ||
        (file === "ci.yml" &&
          [
            "homebrew-preview",
            "validation-scope",
            "pr-description",
            "validation",
            "delivery",
            "plugin-windows",
            "launchd",
          ].includes(name)) ||
        (file === "behavioral-verification.yml" && name === "candidate") ||
        (file === "world-browser.yml" &&
          ["web-browser", "world-latency"].includes(name)) ||
        (file === "release.yml" &&
          [
            "publish",
            "acquire",
            "validate",
            "archives",
            "verify",
            "publication-status",
            "release-label",
            "npm-publish",
            "homebrew-pr",
            "homebrew-smoke",
            "public-download-smoke",
            "deploy-pages",
          ].includes(name));
      expect(installs).toHaveLength(noBunInstall ? 0 : 1);
      if (!noBunInstall) {
        const audit =
          (file === "ci.yml" && name === "dependency-security") ||
          (file === "dependency-security.yml" && name === "audit");
        expect(installs[0]?.run).toBe(
          audit
            ? "bun install --frozen-lockfile --ignore-scripts"
            : "bun install --frozen-lockfile",
        );
        expect(installs[0]?.["working-directory"]).toBeUndefined();
      }
    }
  }
});
