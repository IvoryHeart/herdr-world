import {
  type GuiSettings,
  repoSettingsKey,
  workspaceRepoSettingsKey,
} from "../config/gui-settings";
import { sshReadCommandArgv } from "../terminal/ssh-command";
import { shQuote } from "../utils/process-utils";
import type { RunProcessWithCodeTimeout } from "../workspace/file-types";
import { sourceCheckoutPath } from "../workspace/utils";

/** Prefer Herdr's repository identity, then Git's shared directory. Preserve
 * an existing checkout preference until a common preference is present. */
export async function resolveRepoSettingsKey(
  workspace: any,
  host: string | undefined,
  connectionId: string | undefined,
  settings: GuiSettings,
  run?: RunProcessWithCodeTimeout,
  root = sourceCheckoutPath(workspace),
) {
  const fallback = workspaceRepoSettingsKey(workspace, host, connectionId);
  if (!run || !root || workspace?.worktree?.repo_key) return fallback;
  const git = [
    "git",
    "-C",
    root,
    "rev-parse",
    "--path-format=absolute",
    "--git-common-dir",
  ];
  const result = await run(
    host
      ? sshReadCommandArgv(host, `LC_ALL=C ${git.map(shQuote).join(" ")}`)
      : git,
    10000,
    host ? undefined : { env: { ...process.env, LC_ALL: "C" } },
  );
  // Herdr can retain worktree metadata after a checkout loses its Git
  // directory. Keep its checkout-scoped teardown policy in that case only.
  if (
    result.code === 128 &&
    result.stderr.trim() ===
      "fatal: not a git repository (or any of the parent directories): .git"
  )
    return fallback;
  const common =
    result.code === 0
      ? result.stdout.replace(/\r?\n$/, "").replace(/\/+$/, "")
      : "";
  if (!/^(?:\/|[a-z]:[\\/])[^\r\n\0]+$/i.test(common))
    throw new Error("Cannot verify Git common directory for worktree settings");
  const key = repoSettingsKey(common, host, connectionId);
  return settings.repositories[key] ||
    !fallback ||
    !settings.repositories[fallback]
    ? key
    : fallback;
}
