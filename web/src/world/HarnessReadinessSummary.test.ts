import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { unknownHarnessReadiness } from "../../../shared/harnessReadiness";
import { parseLauncherCatalog, readinessNote } from "./agentProfiles";
import { HarnessReadinessSummary } from "./HarnessReadinessSummary";

test("unknown evidence names retry/configuration and safe source/time", () => {
  const catalog = parseLauncherCatalog({
    kinds: ["codex"],
    readiness: [
      {
        ...unknownHarnessReadiness("codex", "probe-failed", 1_700_000_000_000),
        account: "dev@example.com",
      },
    ],
  });
  const html = renderToStaticMarkup(
    createElement(HarnessReadinessSummary, { catalog }),
  );
  expect(html).toContain("Readiness unknown");
  expect(html).toContain("Check again");
  expect(html).toContain("Edit profiles");
  expect(html).toContain("World harness probe");
  expect(html).toContain('dateTime="2023-11-14T22:13:20.000Z"');
  expect(html).not.toContain("example.com");
  expect(html).not.toContain("Not installed");
  expect(readinessNote("codex", catalog)?.blocked).toBe(false);
});

test("older missing evidence does not fabricate a check time", () => {
  const html = renderToStaticMarkup(
    createElement(HarnessReadinessSummary, {
      catalog: parseLauncherCatalog({ kinds: ["codex"] }),
    }),
  );
  expect(html).toContain("Time unknown");
  expect(html).not.toContain("dateTime");
});

test("missing harnesses fold into one Not installed line; the rest keep a row each", () => {
  const ok = (kind: string, installed: boolean) => ({
    ...unknownHarnessReadiness(kind, "complete", 1),
    installed,
    logged_in: installed ? true : null,
    probe: {
      source: "world-harness-probe" as const,
      state: "ok" as const,
      reason: "complete" as const,
      observed_at: 1,
    },
  });
  const html = renderToStaticMarkup(
    createElement(HarnessReadinessSummary, {
      catalog: parseLauncherCatalog({
        kinds: ["claude", "omp", "kimi", "cline"],
        readiness: [
          ok("claude", true),
          ok("omp", true),
          ok("kimi", false),
          ok("cline", false),
        ],
      }),
    }),
  );
  expect(html.match(/<li>/g)).toHaveLength(2);
  expect(html).toContain("Oh My Pi:");
  expect(html).toContain("<summary>Not installed (2)</summary>");
  expect(html).toContain("Kimi Code, Cline");
});
