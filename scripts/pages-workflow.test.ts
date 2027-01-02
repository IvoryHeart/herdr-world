import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

type Step = {
  name?: string;
  run?: string;
  uses?: string;
  if?: string;
  env?: Record<string, string>;
  with?: { key?: string; path?: string; "restore-keys"?: string };
};
const workflow = Bun.YAML.parse(
  await Bun.file(
    new URL("../.github/workflows/pages.yml", import.meta.url),
  ).text(),
) as {
  on: Record<string, unknown>;
  jobs: {
    build: { steps: Step[] };
    deploy: { needs: string; steps: Step[] };
  };
};
const steps = workflow.jobs.build.steps;
const gateIndex = steps.findIndex(
  (step) => step.name === "Verify live Herdr World installer",
);
const gate = steps[gateIndex]?.run ?? "";
const roots: string[] = [];

test("Pages passes the optional repository analytics code only to the site build", () => {
  const configured = steps.filter((step) => step.env?.SITE_ANALYTICS_CODE);
  expect(configured).toHaveLength(1);
  expect(configured[0]?.run).toBe("bun run build:site");
  expect(configured[0]?.env?.SITE_ANALYTICS_CODE).toBe(
    "${{ vars.SITE_ANALYTICS_CODE }}",
  );
});

test("Pages reuses media only when all render inputs match, and always builds the current site", () => {
  const cache = steps.find(
    (step) => step.name === "Restore exact film render",
  )!;
  expect(cache.with?.path).toBe(".pages-dist/film/media");
  expect(cache.with?.["restore-keys"]).toBeUndefined();
  for (const input of [
    "site/film/**",
    "web/src/**",
    "shared/**",
    "scripts/film-render.ts",
    "tools/chrome/test-chrome.json",
    "bun.lock",
  ])
    expect(cache.with?.key).toContain(input);
  expect(steps.find((step) => step.run === "bun run film:render")?.if).toBe(
    "steps.film.outputs.cache-hit != 'true'",
  );
  expect(
    steps.find((step) => step.run === "bun run build:site")?.if,
  ).toBeUndefined();
});

test("Pages installs the shared reviewed Chrome before browser tests and film rendering", () => {
  const cacheIndex = steps.findIndex(
    (step) => step.with?.path === "~/.cache/herdr-test-chrome",
  );
  const installIndex = steps.findIndex(
    (step) =>
      step.run ===
      'bun scripts/test-chrome.ts "$HOME/.cache/herdr-test-chrome"',
  );
  expect(cacheIndex).toBeGreaterThan(-1);
  expect(installIndex).toBeGreaterThan(cacheIndex);
  const cache = steps[cacheIndex]!;
  expect(cache.uses).toMatch(/^actions\/cache@[0-9a-f]{40}$/);
  expect(cache.with?.key).toBe(
    "test-chrome-${{ hashFiles('tools/chrome/test-chrome.json') }}",
  );
  expect(cache.with?.["restore-keys"]).toBeUndefined();
  expect(cache.if).toBeUndefined();
  expect(steps[installIndex]?.if).toBeUndefined();
  expect(installIndex).toBeGreaterThan(
    steps.findIndex((step) => step.run === "bun install --frozen-lockfile"),
  );
  for (const command of [
    "bun run test scripts/pages-content.test.ts scripts/pages-features.test.ts scripts/pages-analytics.test.ts scripts/pages-workflow.test.ts scripts/pages-film.quick.browser.test.ts",
    "bun run film:render",
  ]) {
    expect(steps.findIndex((step) => step.run === command)).toBeGreaterThan(
      installIndex,
    );
  }
});

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

test("Pages installs locked dependencies before testing, building and rendering the film", () => {
  const setupIndex = steps.findIndex((step) =>
    step.uses?.startsWith("oven-sh/setup-bun@"),
  );
  const installIndex = steps.findIndex(
    (step) => step.run === "bun install --frozen-lockfile",
  );
  expect(setupIndex).toBeGreaterThan(-1);
  expect(installIndex).toBeGreaterThan(setupIndex);
  for (const command of [
    "bun run security:check",
    "bun run test scripts/pages-content.test.ts scripts/pages-features.test.ts scripts/pages-analytics.test.ts scripts/pages-workflow.test.ts scripts/pages-film.quick.browser.test.ts",
    "bun run build:site",
    "bun run film:render",
  ]) {
    expect(steps.findIndex((step) => step.run === command)).toBeGreaterThan(
      installIndex,
    );
  }
});

test("Pages deploys on main pushes or manual dispatch and checks installer availability", async () => {
  expect(Object.keys(workflow.on).sort()).toEqual([
    "push",
    "workflow_dispatch",
  ]);
  expect(workflow.on.push).toEqual({
    branches: ["main"],
    paths: [
      "site/**",
      "herdr-plugin.toml",
      "CHANGELOG.md",
      "openspec/specs/**",
      "openspec/changes/**",
      "scripts/pages-features.ts",
      "docs/TUTORIAL.md",
      "docs/images/**",
      // The film bundles Town's art (site/film/town-art.ts).
      "web/src/world/town/**",
      "web/src/world/terminalColor.ts",
      "shared/terminalColor.ts",
      "bun.lock",
      "package.json",
      "web/package.json",
      "server/package.json",
      "security/**",
      "scripts/dependency-security.ts",
      "scripts/build-pages.ts",
      "scripts/film-render.ts",
      "scripts/test-chrome.ts",
      "tools/chrome/test-chrome.json",
      "scripts/pages-content.ts",
      "scripts/pages-analytics.ts",
      "scripts/openspec-notes.ts",
      "scripts/pages-*.test.ts",
      ".github/workflows/pages.yml",
    ],
  });
  expect(gateIndex).toBeGreaterThan(-1);
  expect(gateIndex).toBeLessThan(
    steps.findIndex((step) =>
      step.uses?.startsWith("actions/upload-pages-artifact@"),
    ),
  );
  // The film's video is rendered into the built site before upload.
  const named = (name: string) => steps.findIndex((step) => step.name === name);
  expect(named("Render the film video")).toBeGreaterThan(
    named("Build landing page and tutorial"),
  );
  expect(named("Render the film video")).toBeLessThan(
    steps.findIndex((step) =>
      step.uses?.startsWith("actions/upload-pages-artifact@"),
    ),
  );
  expect(workflow.jobs.deploy.needs).toBe("build");
  expect(
    workflow.jobs.deploy.steps.some((step) =>
      step.uses?.startsWith("actions/deploy-pages@"),
    ),
  ).toBe(true);
  const url = gate.match(/https:\/\/\S+\/install-herdr-world\.sh/)?.[0];
  expect(url).toBe(
    "https://github.com/IvoryHeart/herdr-world/releases/latest/download/install-herdr-world.sh",
  );
  for (const path of [
    "../site/index.html",
    "../site/main.js",
    "../README.md",
    "../docs/DEPLOYMENT.md",
  ]) {
    expect(await Bun.file(new URL(path, import.meta.url)).text()).toContain(
      url!,
    );
  }
});

test("Pages installer probe requires HTTP 200 over HTTPS and fails closed on curl errors", () => {
  const root = mkdtempSync(join(tmpdir(), "pages-gate-test-"));
  roots.push(root);
  writeFileSync(
    join(root, "curl"),
    '#!/bin/sh\nprintf "%s\\n" "$@" > "$PROBE_ARGS"\nprintf "%s" "$PROBE_STATUS"\nexit "$PROBE_EXIT"\n',
    { mode: 0o755 },
  );
  for (const [exitCode, status] of [
    [0, 200],
    [0, 204],
    [0, 302],
    [22, 404],
    [22, 500],
    [6, 0],
    [28, 200],
    [60, 0],
  ]) {
    const result = Bun.spawnSync(["sh", "-c", gate], {
      env: {
        ...process.env,
        PATH: `${root}:${process.env.PATH ?? ""}`,
        PROBE_ARGS: join(root, "args"),
        PROBE_EXIT: String(exitCode),
        PROBE_STATUS: String(status),
      },
    });
    const available = exitCode === 0 && status === 200;
    expect(result.exitCode).toBe(available ? 0 : 1);
    if (!available) {
      expect(result.stderr.toString()).toContain(
        "Publish a Herdr World release as Latest",
      );
    }
  }
  const args = readFileSync(join(root, "args"), "utf8").trim().split("\n");
  for (const flag of ["--fail", "--location", "--silent", "--show-error"]) {
    expect(args).toContain(flag);
  }
  expect(args[args.indexOf("--proto") + 1]).toBe("=https");
  expect(args[args.indexOf("--proto-redir") + 1]).toBe("=https");
  expect(args[args.indexOf("--connect-timeout") + 1]).toBe("10");
  expect(args[args.indexOf("--max-time") + 1]).toBe("60");
  expect(args[args.indexOf("--write-out") + 1]).toBe("%{http_code}");
  expect(args.at(-1)).toEndWith(
    "/releases/latest/download/install-herdr-world.sh",
  );
});

test("only a fully published stable release dispatches Pages from main", async () => {
  const release = Bun.YAML.parse(
    await Bun.file(
      new URL("../.github/workflows/release.yml", import.meta.url),
    ).text(),
  ) as {
    jobs: Record<
      string,
      {
        if?: string;
        needs?: string[];
        permissions?: Record<string, string>;
        steps?: Array<Step & { env?: Record<string, string> }>;
      }
    >;
  };
  const handoff = release.jobs["deploy-pages"];
  expect(handoff).toBeDefined();
  expect(handoff.needs).toEqual(["publish", "npm-publish"]);
  // Tagged bytes pass channel acceptance; Pages is independent of the tap.
  expect(handoff.if).toBe(
    "${{ !cancelled() && !failure() && !contains(github.ref_name, '-rc.') }}",
  );
  expect(handoff.permissions).toEqual({ actions: "write" });
  expect(handoff.steps).toHaveLength(1);
  expect(handoff.steps![0].env).toEqual({
    GH_TOKEN: "${{ github.token }}",
    GH_REPO: "${{ github.repository }}",
  });
  expect(handoff.steps![0].run).toBe("gh workflow run pages.yml --ref main");
});

test("Pages rebuilds the generated feature reference when specs, notes or rendering change", () => {
  const push = workflow.on.push as { paths: string[] };
  for (const path of [
    "openspec/specs/**",
    "openspec/changes/**",
    "scripts/pages-features.ts",
    "scripts/openspec-notes.ts",
  ])
    expect(push.paths).toContain(path);
});
