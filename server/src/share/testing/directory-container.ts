/**
 * A share container made of a local folder, for tests that run real git on
 * both sides of a copy-in, push and pull (openspec share-world, tasks 2.4 and
 * 2.4a). Every `<engine> exec ... <command>` the share code builds runs
 * as the same command on this computer with `/workspace` pointing into the
 * folder; `dd`, `stat`, `ln -T` and `mv -T` (GNU options this platform may
 * lack) are done here, everything else is the real program. Anything that is not
 * an engine call runs unchanged.
 */
import { link, lstat, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type CopyProcess, spawnCopyProcess } from "../copy-process";

const WORKSPACE = "/workspace";

/** The folder `/workspace` is in a directory container rooted at `root`. */
export const workspaceIn = (root: string) => join(root, "workspace");

export function directoryContainer(root: string, engine: string): CopyProcess {
  const inside = (text: string) =>
    text.replaceAll(WORKSPACE, workspaceIn(root));
  const done = (code: number, text = "") => ({
    code,
    stdout: new TextEncoder().encode(text),
    stderr: "",
  });
  return async (argv, options) => {
    if (argv[0] !== engine) return spawnCopyProcess(argv, options);
    const at = argv.indexOf("box");
    // After the container, the image's privilege check, then the command.
    const command = argv.slice(at + 3).map(inside);
    if (command[0] === "stat") {
      const info = await stat(command.at(-1) ?? "").catch(() => null);
      if (!info) return done(1);
      return done(
        0,
        `${info.isDirectory() ? "directory" : "regular file"}:${info.size}\n`,
      );
    }
    if (command[0] === "dd" && command[1]?.startsWith("of=")) {
      const bytes = !options.stdin
        ? new Uint8Array()
        : "text" in options.stdin
          ? new TextEncoder().encode(options.stdin.text)
          : await Bun.file(options.stdin.file).bytes();
      await writeFile(command[1].slice(3), bytes, { flag: "wx" });
      return done(0);
    }
    if (command[0] === "dd" && command[1]?.startsWith("if="))
      return done(0, await Bun.file(command[1].slice(3)).text());
    // GNU's `-T` (never into a folder of that name) as this platform does it.
    if (command[0] === "ln" && command.includes("-T")) {
      const [from = "", to = ""] = command.slice(-2);
      return link(from, to).then(
        () => done(0),
        () => done(1),
      );
    }
    if (command[0] === "mv" && command.includes("-T")) {
      const [from = "", to = ""] = command.slice(-2);
      const taken = await lstat(to).catch(() => null);
      // GNU's `-n` leaves both where they are and, before 9.2, still exits 0.
      if (command.includes("-n") && taken) return done(0);
      return rename(from, to).then(
        () => done(0),
        () => done(1),
      );
    }
    const result = await spawnCopyProcess(command, options);
    // Git names worktrees by where they really are; the container says /workspace.
    return command.includes("worktree") && command.includes("list")
      ? done(
          result.code,
          new TextDecoder()
            .decode(result.stdout)
            .replaceAll(workspaceIn(root), WORKSPACE),
        )
      : result;
  };
}
