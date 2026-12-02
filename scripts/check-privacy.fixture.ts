import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Assemble disallowed fixtures so these regressions obey the publication rule.
export const ip = (...parts: number[]) => parts.join(".");
export const secret = Array.from({ length: 64 }, (_, i) =>
  (i % 16).toString(16),
).join("");
export const home = ["", "home", "operator", "report.md"].join("/");
export const email = ["operator", "mail-provider.com"].join("@");
export const noreply = ["12345+example-user", "users.noreply.github.com"].join(
  "@",
);
export const tailnet = ["desktop", "private-tailnet", "ts", "net"].join(".");
export const login = `https://world.example/login?token=${secret}`;
export const metadataCases = [
  [
    "claude-session-link",
    ["https://claude.ai", "code", "session_fixture-123"].join("/"),
  ],
  ["claude-session-trailer", ["Claude", "Session: fixture-123"].join("-")],
  ["claude-code-footer", ["Generated with", "Claude Code"].join(" ")],
  [
    "claude-coauthor",
    ["Co-Authored-By:", "Claude <claude@example.invalid>"].join(" "),
  ],
  ["private-ip", ip(10, 1, 2, 3)],
  ["tailnet-ipv6", ["fd7a", "115c", "a1e0", "", "1234"].join(":")],
  ["tailnet-host", tailnet],
  ["home-path", home],
  ["email", email],
  ["login-token", login],
  ["world-password", `HERDR_WORLD_PASSWORD=${secret}`],
  ["session-secret", `SESSION_SECRET="${secret}"`],
] as const;

export type RepositoryFixture = {
  root: string;
  git: (...args: string[]) => string;
  commit: (content: string, path?: string) => string;
  base: string;
};
export function repository(run: (fixture: RepositoryFixture) => void) {
  const root = mkdtempSync(join(tmpdir(), "privacy-check-"));
  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const commit = (content: string, path = "report.md") => {
    writeFileSync(join(root, path), content);
    git("add", "--", path);
    git("-c", "core.hooksPath=/dev/null", "commit", "-qm", "fixture");
    return git("rev-parse", "HEAD");
  };
  try {
    git("init", "-q", "-b", "main");
    git("config", "user.name", "Example");
    git("config", "user.email", noreply);
    const base = commit(`Existing legacy context ${home}\n`);
    git("update-ref", "refs/remotes/origin/main", base);
    run({ root, git, commit, base });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

export const script = join(import.meta.dir, "check-privacy.ts");
export function cli(root: string, args: string[]) {
  return spawnSync(process.execPath, [script, ...args], {
    cwd: root,
    encoding: "utf8",
    env: process.env,
  });
}
