import { posix as path } from "node:path";
import { harnessEntry } from "../../../shared/harnessRegistry";
import { configuredHome, folderVariables } from "./harness-folders";

/** The two MCP readers share the host read, with launch-specific root overrides. */
export async function accountHomes(
  roots: Record<string, string>,
  value: (key: string) => Promise<string>,
) {
  const env = Object.fromEntries(
    await Promise.all(
      folderVariables(["claude", "codex"]).map(async (name) => [
        name,
        await value(name),
      ]),
    ),
  );
  return (home: string) => {
    const ctx = { home, env };
    const claudeHome = roots.claude ?? configuredHome("claude", ctx);
    const user = harnessEntry("claude").folders!.parts.userFile!;
    const standard = claudeHome === configuredHome("claude", { home, env: {} });
    return {
      claudeHome,
      claudeJson: standard
        ? path.join(home, user.atDefault.slice(2))
        : path.join(claudeHome, user.inHome),
      codexHome: roots.codex ?? configuredHome("codex", ctx),
    };
  };
}
