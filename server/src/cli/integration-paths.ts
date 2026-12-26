import {
  candidateFolders,
  configuredHome,
  type HarnessFolder,
} from "../agent/harness-folders";
import { harnessEntry } from "../../../shared/harnessRegistry";
import { join } from "node:path";
import type { CliRuntime } from "./command";
import { WORLD_HARNESSES } from "./harness-names";

export { WORLD_HARNESSES };
export type WorldHarness = (typeof WORLD_HARNESSES)[number];
export const SHARED_HARNESSES: readonly WorldHarness[] = [
  "codex",
  "pi",
  "kimi",
];

function context(runtime: CliRuntime) {
  return {
    home: runtime.env.HOME || runtime.homeDir,
    platform: runtime.platform,
    env: runtime.env,
  };
}
/** @internal Single-location calculation, also used to explain a missing folder. */
export function integrationPaths(
  harness: WorldHarness,
  runtime: CliRuntime,
  source?: HarnessFolder,
) {
  const part = harnessEntry(harness).folders?.parts.skills;
  if (!part) return null;
  const ctx = context(runtime);
  const config = source?.path ?? configuredHome(harness, ctx);
  const skills = part.startsWith("~/")
    ? join(ctx.home, part.slice(2))
    : join(config, part);
  const id = SHARED_HARNESSES.includes(harness) ? "shared" : harness;
  return {
    config,
    skills,
    folder: join(skills, "herdr-world"),
    file: join(skills, "herdr-world/SKILL.md"),
    id,
    source,
    preference:
      source && !source.default && id !== "shared" ? id + "-" + source.key : id,
  };
}
export type IntegrationPath = NonNullable<ReturnType<typeof integrationPaths>>;
export function integrationFolders(
  harness: WorldHarness,
  runtime: CliRuntime,
  selector?: string,
) {
  const ctx = context(runtime);
  const fallback = integrationPaths(harness, runtime);
  if (!fallback) return [];
  const folders = candidateFolders(harness, ctx);
  if (!folders.length) return selector ? [] : [fallback];
  return folders
    .filter(
      (f) =>
        !selector ||
        selector === f.path ||
        selector === f.display ||
        selector === f.key,
    )
    .map((f) => integrationPaths(harness, runtime, f)!);
}
export function evidence(paths: IntegrationPath) {
  const f = paths.source;
  return f
    ? " [" + f.label + " " + f.key + " " + f.found_by.join(",") + "]"
    : "";
}
