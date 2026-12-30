import { existsSync, readFileSync, realpathSync } from "node:fs";
import { planWorldBrowserCases } from "./world-browser-cases";
import timings from "./world-browser-timings.json";
import { join, relative, resolve, sep } from "node:path";
import { CHROME } from "./affected";

/**
 * Suites whose input delays the non-blocking World latency trend reports.
 * They assert only what does not depend on the runner's speed, so CI runs
 * them in the ordinary shards below; the trend job runs them again, one at a
 * time on quiet runners, to record timing (scripts/latency-trend.ts).
 */
export const worldLatencyTrendSuites = [
  "ProductionContexts.board.quick.browser",
  "ProductionContexts.town.quick.browser",
  "ProductionContexts.animated.quick.browser",
  "ConcurrentContexts.desktop.quick.browser",
  "ConcurrentContexts.phone.quick.browser",
].map((name) => `web/src/world/${name}.test.ts`);

/** Native frame/raster budgets run repeatedly on a quiet pinned setup. */
export const worldPerformanceSuites = [
  "web/src/world/town/TownFrameBudget.browser.test.ts",
  "web/src/world/ChatFrameBudget.browser.test.ts",
];
export const worldPerformanceIgnorePattern = ignorePattern(
  worldPerformanceSuites,
);

// Opt-in report suites share the browser queue but never join protected shards.
export const reportBrowserSuites = [
  "scripts/town-golden.quick.browser.test.ts",
  "scripts/town-golden-negative.quick.browser.test.ts",
];

/**
 * End-to-end consumers of the World runtime: a change to the runtime itself
 * (WORLD_RUNTIME in validation-scope.ts) runs them even when the import graph
 * does not reach them.
 */
export const worldRuntimeSuites = [
  ...worldLatencyTrendSuites,
  "web/src/world/ProductionContexts.quick.browser.test.ts",
  ...[
    "shell",
    "windows",
    "admission",
    "resources",
    "resume",
    "authority",
    "shared-inspector",
  ].map(
    (scenario) =>
      `web/src/world/WorldTerminalHandoff.${scenario}.quick.browser.test.ts`,
  ),
];

/** Discover tests from source; timing entries never add or remove suites. @internal */
export function discoverWorldBrowserSuites(
  root = join(import.meta.dir, ".."),
): string[] {
  const directory = join(root, "web/src/world");
  return [...new Bun.Glob("**/*.test.{ts,tsx}").scanSync({ cwd: directory })]
    .sort()
    .filter((path) =>
      browserSource(readFileSync(join(directory, path), "utf8")),
    )
    .map((path) => `web/src/world/${path}`);
}

export const worldBrowserSuites = discoverWorldBrowserSuites().filter(
  (file) => !worldPerformanceSuites.includes(file),
);
export const worldBrowserCasePlan = planWorldBrowserCases(
  worldBrowserSuites,
  timings.cases,
);
// A file can occur on multiple shards; its cases are disjoint. One task also
// catches every name missing from JUnit, so discovery never depends on timings.
export const worldBrowserShards = worldBrowserCasePlan.map((workers) => [
  ...new Set(workers.flatMap((tasks) => tasks.map((task) => task.file))),
]);

// Preserve lightweight batches and their artifact namespace. Sharded batches
// both use isolated case workers; unsharded runs retain file parallelism.
export const worldBrowserParallelSuites = [
  "AnswerDeliveries.quick.browser",
  "CoreControl.quick.browser",
  "CoreTerminalWatch.quick.browser",
  "CoreViewOnly.quick.browser",
  "NeedsYouCard.quick.browser",
  "WorldNavigatorWorktree.quick.browser",
  "WorldViewErrorBoundary.quick.browser",
  "groups/GroupsWindow.quick.browser",
  "useSpacesTabWindowArrangement.quick.browser",
  "windows/WindowFrame.quick.browser",
  "windows/WorldPanel.quick.browser",
].map((name) => `web/src/world/${name}.test.ts`);
export const worldBrowserIgnorePattern = ignorePattern([
  ...worldBrowserSuites,
  ...worldPerformanceSuites,
]);

/**
 * Chrome-driven suites outside World. CI runs them in their own job of the
 * browser workflow rather than one file at a time inside repository
 * validation, where they took about half of the unit-test time.
 */
export const webBrowserSuites = [
  "scripts/pages-film.quick.browser.test.ts",
  "web/src/features/index.quick.browser.test.ts",
  "web/src/appStartup.quick.browser.test.ts",
  "web/src/productionBoot.quick.browser.test.ts",
  "server/src/world/appearance.quick.browser.test.ts",
  "server/src/world/core-shared-state.quick.browser.test.ts",
  "web/src/uiScale.panes.browser.test.ts",
  "web/src/uiScale.connections.browser.test.ts",
  "web/src/uiScale.configuration.browser.test.ts",
  "web/src/uiScale.terminal.browser.test.ts",
  "web/src/uiScale.terminalLinks.browser.test.ts",
  "web/src/uiScale.terminalLinksTown.browser.test.ts",
  "web/src/uiScale.terminalLinksBoard.browser.test.ts",
  "web/src/filePreviewNavigation.browser.test.ts",
  "server/src/herdr-core/source-links.quick.browser.test.ts",
  "server/src/herdr-core/source-links-host.quick.browser.test.ts",
  "web/src/promptAnswers.quick.browser.test.ts",
  "web/src/chatMenus.quick.browser.test.ts",
  "web/src/mobileTerminal.browser.test.ts",
  "web/src/layerStack.quick.browser.test.ts",
  "web/src/components/VisualPreview.browser.test.ts",
  "web/src/components/TerminalThemeDialog.browser.test.ts",
  "web/src/components/HerdrSetupCard.browser.test.ts",
  "web/src/components/ThemedSelect.browser.test.ts",
  "web/src/components/WindowArrangementMenu.quick.browser.test.ts",
  "web/src/components/MobileTabSheet.quick.browser.test.ts",
  "web/src/components/chat/ChatShares.quick.browser.test.ts",
  "web/src/components/WorkspaceInspectorPortal.quick.browser.test.ts",
  "server/src/workspace/html-preview.quick.browser.test.ts",
  "server/src/herdr-core/files.quick.browser.test.ts",
  "server/src/ide/webview-origin.quick.browser.test.ts",
  "server/src/service/sign-in.quick.browser.test.ts",
];
/** Everything the browser workflow runs, for repository validation to skip. */
export const browserWorkflowIgnorePattern = ignorePattern([
  ...worldBrowserSuites,
  ...worldPerformanceSuites,
  ...webBrowserSuites,
]);

// Repository-relative paths: a `**/` prefix would also skip an ordinary test
// that shares a registered suite's name in another directory.
function ignorePattern(paths: string[]) {
  return `{${paths.join(",")}}`;
}

function browserSource(source: string) {
  return /^\/\/ @world-browser-suite\b/m.test(source) || CHROME.test(source);
}

export function selectWorldBrowserShard(shard?: string): string[] {
  if (!shard) return [...worldBrowserSuites];
  const match = /^(\d+)\/(\d+)$/.exec(shard);
  const index = Number(match?.[1]);
  const total = Number(match?.[2]);
  if (total !== worldBrowserShards.length || index < 1 || index > total) {
    throw new Error(
      `World shard must be 1/${worldBrowserShards.length} through ${worldBrowserShards.length}/${worldBrowserShards.length}`,
    );
  }
  return [...worldBrowserShards[index - 1]!];
}

export async function assertWorldBrowserInventory(
  root = process.cwd(),
  suites = [...worldBrowserSuites, ...worldPerformanceSuites],
) {
  const actual: string[] = [];
  for await (const path of new Bun.Glob("**/*.test.{ts,tsx}").scan({
    cwd: join(root, "web/src/world"),
  })) {
    const source = await Bun.file(join(root, "web/src/world", path)).text();
    if (browserSource(source)) actual.push(`web/src/world/${path}`);
  }
  const expected = new Set(suites);
  const missing = actual.filter((path) => !expected.has(path));
  const nonexistent = suites.filter((path) => !actual.includes(path));
  if (expected.size !== suites.length || missing.length || nonexistent.length) {
    throw new Error(
      `World browser inventory mismatch: unassigned=${missing.join(",")}; missing=${nonexistent.join(",")}; duplicate=${expected.size !== suites.length}`,
    );
  }
}

export async function assertWebBrowserInventory(root = process.cwd()) {
  const actual: string[] = [];
  for (const directory of ["web/src", "server/src"]) {
    for await (const path of new Bun.Glob("**/*.test.{ts,tsx}").scan({
      cwd: join(root, directory),
    })) {
      const file = `${directory}/${path}`;
      if (file.startsWith("web/src/world/")) continue;
      if (browserSource(await Bun.file(join(root, file)).text()))
        actual.push(file);
    }
  }
  // Script suites opt in explicitly: diagnostic unit controls also mention Chrome.
  if (existsSync(join(root, "scripts")))
    for await (const path of new Bun.Glob("**/*.test.{ts,tsx}").scan({
      cwd: join(root, "scripts"),
    })) {
      if (
        /^\/\/ @web-browser-suite\b/m.test(
          await Bun.file(join(root, "scripts", path)).text(),
        )
      )
        actual.push(`scripts/${path}`);
    }
  const missing = actual.filter((path) => !webBrowserSuites.includes(path));
  const nonexistent = webBrowserSuites.filter((path) => !actual.includes(path));
  if (missing.length || nonexistent.length) {
    throw new Error(
      `Web browser inventory mismatch: unassigned=${missing.join(",")}; missing=${nonexistent.join(",")}`,
    );
  }
}

/**
 * Whether Bun selectors can include Chrome. Unknown filters and options are
 * conservatively queued: option values are not necessarily test paths.
 */
export function includesBrowserSuites(
  args: readonly string[],
  root = process.cwd(),
): boolean {
  return includesSuites(
    args,
    [
      ...webBrowserSuites,
      ...worldBrowserSuites,
      ...worldPerformanceSuites,
      ...reportBrowserSuites,
    ],
    root,
  );
}

function includesSuites(
  args: readonly string[],
  suites: readonly string[],
  root: string,
): boolean {
  const valueFlags = new Set([
    "-t",
    "--test-name-pattern",
    "--timeout",
    "--max-concurrency",
    "--reporter",
    "--reporter-outfile",
    "--seed",
    "--rerun-each",
    "--retry",
  ]);
  // Boolean options that never widen file selection. World case tasks pass
  // --pass-with-no-tests; counting it as unknown made every nested unit
  // runner warm Chrome on CI before a one-file run.
  const booleanFlags = new Set(["--pass-with-no-tests"]);
  const paths: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (!arg.startsWith("-")) {
      paths.push(arg);
      continue;
    }
    if (booleanFlags.has(arg)) continue;
    if (!valueFlags.has(arg.split("=", 1)[0]!)) return true;
    if (!arg.includes("=") && ++i >= args.length) return true;
  }
  // No path means Bun's default full run, even when only flags were supplied.
  if (paths.length === 0) return true;
  return paths.some((arg) => {
    const absolute = resolve(root, arg);
    if (!existsSync(absolute)) return true;
    try {
      const path = relative(realpathSync(root), realpathSync(absolute))
        .split(sep)
        .join("/");
      if (!path || path === ".." || path.startsWith("../")) return true;
      return suites.some(
        (suite) => suite === path || suite.startsWith(`${path}/`),
      );
    } catch {
      return true;
    }
  });
}
