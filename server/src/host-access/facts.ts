/** Bounded filesystem observations shared by Chat and the workspace explorer. */
import { onlyMissing, unixReach, type HostShell } from "./host";
import { parseStatLines, statArgv, type HostFileInfo } from "./stat";

export function hostFacts(shell: HostShell, timeoutMs = 15_000) {
  const run = async (argv: string[]) => {
    const result = await shell.exec(argv, timeoutMs);
    if (result.code !== 0 && !onlyMissing(result.stderr))
      throw new Error(result.stderr || `Host command failed (${result.code})`);
    return result;
  };
  const parse = (bytes: Buffer) => {
    const result = parseStatLines(bytes.toString("utf8"));
    if (result.malformed)
      throw new Error("The host's file listing is unreadable");
    return result.entries;
  };
  return {
    async stat(paths: readonly string[]): Promise<Map<string, HostFileInfo>> {
      const reach = await unixReach(shell);
      return parse((await run(statArgv(reach.stat, paths))).stdout);
    },
    async list(root: string, args: string[], limit = 10_000) {
      const reach = await unixReach(shell);
      const argv = [
        "find",
        "-L",
        root,
        ...args,
        "-exec",
        ...statArgv(reach.stat, []).slice(0, -1),
        "{}",
        "+",
      ];
      // statArgv ends in --; keep it before find's substituted names.
      argv.splice(argv.indexOf("{}"), 0, "--");
      const found = parse((await run(argv)).stdout);
      if (found.size > limit)
        throw new Error("The host's file listing exceeds its limit");
      return found;
    },
    async real(path: string): Promise<string | null> {
      const reach = await unixReach(shell);
      const result = await run([...reach.realpath, "--", path]);
      return result.code === 0
        ? result.stdout.toString("utf8").replace(/\n$/, "")
        : null;
    },
  };
}
