/**
 * A fake git and container for push and pull tests (openspec share-world,
 * task 2.4a): one repository `checkout-api` on this computer and its copy in
 * the share container, one shared file, all held in a mutable `state` the
 * test changes between a preview and its apply. Every argv is recorded by
 * `fakeCopyProcess`, so golden argv and refusals are checked without git or
 * an engine.
 */
import { writeFile } from "node:fs/promises";
import type { CopyProcessOptions } from "../copy-process";
import { fakeCopyProcess, insideCommand } from "./copy-process";

export const OLD = "a".repeat(40);
export const NEW = "b".repeat(40);
const TREE = "e".repeat(40);
const BLOB = "f".repeat(40);

type Reply = { code?: number; stdout?: string | Uint8Array };

/** What the fake answers; tests change it to move either side. */
export type UpdateState = {
  /** The local work tree's top folder. */
  top: string;
  /** This computer's `main`. */
  localMain: string;
  /** This computer's `refs/heads/share/demo/main`, or null when absent. */
  localShareRef: string | null;
  /** The branch checked out on this computer. */
  localHead: string;
  /** The container's `main`, or null when the copy has no such branch. */
  containerMain: string | null;
  /** Whether `/workspace/checkout-api` holds a repository. */
  containerRepository: boolean;
  /** Whether `older` is an ancestor of `newer`, on either side. */
  ancestor: boolean;
  /** The text of the one new blob the new commits add. */
  newBlob: string;
  /** The container's shared file, or null when it isn't there. */
  sharedFile: string | null;
  /** `stat`'s type for the shared file. */
  sharedType: string;
  /** The commit a bundle's `main` names when checked here. */
  bundleHead: string;
  /** What `git diff --unified=3` prints for one file in the preview's quarantine. */
  reviewDiff: string;
};

/** A fresh state: the container one push behind, a clean blob, a shared text file. */
export function initialState(top: string): UpdateState {
  return {
    top,
    localMain: NEW,
    localShareRef: null,
    localHead: "refs/heads/main",
    containerMain: OLD,
    containerRepository: true,
    ancestor: true,
    newBlob: "export const ok = 1;\n",
    sharedFile: "one\ntwo\n",
    sharedType: "regular file",
    bundleHead: NEW,
    reviewDiff:
      "diff --git a/f b/f\n--- a/f\n+++ b/f\n@@ -1 +1 @@\n-old\n+new\n",
  };
}

/** A git and container that answer from `state`; `rule` answers first when it returns a reply. */
export function updateWorld(
  state: UpdateState,
  rule: (
    argv: string[],
    options: CopyProcessOptions,
  ) => Reply | undefined = () => undefined,
) {
  const encode = (text: string) => new TextEncoder().encode(text);
  const local = async (argv: string[]): Promise<Reply> => {
    if (argv.includes("--show-prefix"))
      return { stdout: `true\n\n${state.top}\n` };
    if (argv.includes("--verify")) {
      const ref = argv.at(-1) ?? "";
      // The preview's quarantine holds what the bundle named.
      if (ref === "refs/heads/review^{commit}")
        return { stdout: `${state.bundleHead}\n` };
      const commit = ref.startsWith("refs/heads/share/")
        ? state.localShareRef
        : state.localMain;
      return commit ? { stdout: `${commit}\n` } : { code: 1 };
    }
    if (argv.includes("symbolic-ref"))
      return { stdout: `${state.localHead}\n` };
    if (argv.includes("-e")) return { code: 0 };
    if (argv.includes("--is-ancestor")) return { code: state.ancestor ? 0 : 1 };
    if (argv.includes("--count")) return { stdout: "2\n" };
    if (argv.includes("--git-path"))
      return { stdout: `${state.top}/.git/objects\n` };
    if (argv.includes("--raw"))
      return {
        stdout: `:100644 100755 ${"1".repeat(40)} ${"2".repeat(40)} M\0src/a.ts\0:000000 100644 ${"0".repeat(40)} ${"3".repeat(40)} A\0.github/workflows/ci.yml\0`,
      };
    if (argv.includes("--numstat"))
      return {
        stdout: "1\t1\tsrc/a.ts\0" + "3\t0\t.github/workflows/ci.yml\0",
      };
    if (argv.includes("--unified=3")) return { stdout: state.reviewDiff };
    if (argv.includes("diff")) return { stdout: "src/a.ts\0README.md\0" };
    if (argv.includes("--objects"))
      return { stdout: `${NEW}\n${TREE} \n${BLOB} src/a.ts\n` };
    if (argv.includes("--batch-check"))
      return {
        stdout: `${BLOB} blob ${encode(state.newBlob).length}\n${TREE} tree 30\n`,
      };
    if (argv.includes("--batch")) {
      const content = encode(state.newBlob);
      return {
        stdout: Buffer.concat([
          encode(`${BLOB} blob ${content.length}\n`),
          content,
          new Uint8Array([10]),
        ]),
      };
    }
    if (argv.includes("create")) {
      await writeFile(argv[argv.indexOf("--quiet") + 1] ?? "", "bundle");
      return {};
    }
    if (argv.includes("list-heads"))
      return { stdout: `${state.bundleHead} refs/heads/main\n` };
    return {};
  };
  const inside = (command: string[]): Reply => {
    const [program] = command;
    if (program === "test") return { code: state.containerRepository ? 0 : 1 };
    if (program === "stat") {
      if (command.at(-1)?.endsWith(".bundle"))
        return { stdout: "regular file:6\n" };
      return state.sharedFile === null
        ? { code: 1 }
        : {
            stdout: `${state.sharedType}:${encode(state.sharedFile).length}\n`,
          };
    }
    if (program === "dd" && command[1]?.startsWith("if="))
      return { stdout: state.sharedFile ?? "" };
    if (program === "cat") return { stdout: "bundle" };
    if (program === "git") {
      if (command.includes("worktree"))
        return {
          stdout: `worktree /workspace/checkout-api\0HEAD ${state.containerMain}\0branch refs/heads/main\0\0`,
        };
      if (command.includes("--verify"))
        return state.containerMain
          ? { stdout: `${state.containerMain}\n` }
          : { code: 1 };
      if (command.includes("-e")) return { code: state.ancestor ? 0 : 1 };
      if (command.includes("--is-ancestor"))
        return { code: state.ancestor ? 0 : 1 };
      if (command.includes("--count")) return { stdout: "2\n" };
      if (command.includes("diff")) return { stdout: "src/a.ts\0" };
    }
    return {};
  };
  return fakeCopyProcess(async (argv, options) => {
    const own = rule(argv, options);
    if (own) return own;
    if (argv[0] === "git") return local(argv);
    return inside(insideCommand(argv));
  });
}
