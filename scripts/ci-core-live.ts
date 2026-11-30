import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

/** Core adapters and their live fixtures share one PR acceptance boundary. @internal */
export function coreLiveRequired(
  event: string,
  paths: readonly string[],
): boolean {
  return (
    event === "pull_request" &&
    paths.some((path) => path.startsWith("server/src/herdr-core/"))
  );
}

if (import.meta.main) {
  const event = process.env.GITHUB_EVENT_NAME ?? "";
  let paths: string[] = [];
  if (event === "pull_request") {
    const base = process.env.CORE_LIVE_BASE;
    const head = process.env.CORE_LIVE_HEAD;
    assert(
      base && head && [base, head].every((ref) => /^[a-f0-9]{40}$/.test(ref)),
      "Core live selection requires immutable PR base and head SHAs",
    );
    // The whole PR, including deletions/renames, owns this gate. A later
    // unrelated commit must not erase a core change from the selection.
    paths = execFileSync(
      "git",
      ["diff", "--name-only", "--no-renames", "-z", `${base}...${head}`],
      { encoding: "utf8" },
    )
      .split("\0")
      .filter(Boolean);
  }
  const output = `required=${coreLiveRequired(event, paths)}\n`;
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, output);
  else process.stdout.write(output);
}
