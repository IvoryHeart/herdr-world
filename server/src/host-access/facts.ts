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
  const parse = (bytes: Buffer, paths?: readonly string[]) => {
    const result = parseStatLines(bytes.toString("utf8"), paths);
    if (result.malformed)
      throw new Error("The host's file listing is unreadable");
    return result.entries;
  };
  return {
    async stat(paths: readonly string[]): Promise<Map<string, HostFileInfo>> {
      const reach = await unixReach(shell);
      const found = new Map<string, HostFileInfo>();
      for (let offset = 0; offset < paths.length; offset += 128) {
        const batch = paths.slice(offset, offset + 128);
        for (const [path, info] of parse(
          (await run(statArgv(reach.stat, batch))).stdout,
          batch,
        ))
          found.set(path, info);
      }
      return found;
    },
    async paths(root: string, args: string[], limit = 10_000) {
      const output = (await run(["find", "-L", root, ...args, "-print0"]))
        .stdout;
      if (!output.length) return [];
      const paths = output.toString("utf8").split("\0");
      if (
        output.length > 1024 * 1024 ||
        paths.pop() !== "" ||
        paths.length > limit ||
        paths.some((path) => !path.startsWith("/")) ||
        new Set(paths).size !== paths.length
      )
        throw new Error("Invalid host file listing");
      return paths;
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
