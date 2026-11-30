import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { isDependabotPullRequest } from "./dependabot-event";
import {
  dependabotMetadataEmails,
  publishedAttributionFile,
  reviewedAttributionEmails,
  reviewedHistoricalPrivacyFinding,
  reservedEmailDomain,
  syntheticCredential,
  syntheticHomeUsers,
  syntheticWorldPasswordBindings,
} from "./privacy-allowlist";

type Rule =
  | "private-ip"
  | "tailnet-ipv6"
  | "tailnet-host"
  | "home-path"
  | "email"
  | "login-token"
  | "world-password"
  | "session-secret"
  | "claude-session-link"
  | "claude-session-trailer"
  | "claude-code-footer"
  | "claude-coauthor";
export type PrivacyFinding = {
  file: string;
  line: number;
  rule: Rule;
  commit?: string;
};

function emailMatches(line: string) {
  return [
    ...line.matchAll(
      /[a-z0-9.!#$%&'*+/=?^_`{|}~-]+(?:\[[a-z0-9-]+\])?@((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63})\b/gi,
    ),
  ].filter(
    (match) =>
      // Package versions/patch filenames are not mailbox domains.
      !/^\d+\.\d+\.\d+(?:[-+][a-z0-9.-]+)?(?:\.patch)?$/i.test(match[1]),
  );
}

/** Only rule IDs escape this function: never return matched private material. */
export function privacyRules(
  line: string,
  publishedEmails: ReadonlySet<string> = new Set(),
  syntheticWorldPasswordBinding?: string,
): Rule[] {
  const rules = new Set<Rule>();
  if (/\bclaude\.ai\/code\/session_[a-z0-9][a-z0-9_-]*/i.test(line))
    rules.add("claude-session-link");
  if (/^[ \t]*Claude-Session[ \t]*:/i.test(line))
    rules.add("claude-session-trailer");
  if (/\bGenerated[ \t]+with[ \t]+\[?Claude[ \t]+Code\b/i.test(line))
    rules.add("claude-code-footer");
  if (/^[ \t]*Co-Authored-By:[ \t]*Claude\b/i.test(line))
    rules.add("claude-coauthor");
  for (const match of line.matchAll(
    /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g,
  )) {
    const octets = match[0].split(".").map(Number);
    if (octets.some((part) => part > 255)) continue;
    const [a, b] = octets;
    if (
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    )
      rules.add("private-ip");
  }
  if (/(?<![\da-f:])fd7a:115c:a1e0:(?=[:\da-f])/i.test(line))
    rules.add("tailnet-ipv6");
  if (/\b(?:[a-z0-9-]+\.)+ts\.net\b/i.test(line)) rules.add("tailnet-host");
  for (const match of line.matchAll(/\/(?:home|Users)\/([^/\s"'`]+)/g))
    if (!syntheticHomeUsers.has(match[1])) rules.add("home-path");
  for (const match of emailMatches(line))
    if (
      !reservedEmailDomain.test(match[1]) &&
      !publishedEmails.has(match[0].toLowerCase())
    )
      rules.add("email");

  // Quoted literals, shell assignments and copied links; interpolation stays
  // synthetic. Token/session literals need a plausible length; passwords do not.
  const value = String.raw`(?:"([^"\r\n]*)"|'([^'\r\n]*)'|(\$\{[^}\r\n]*\}|<[^>\r\n]*>|[^\s"'\x60&<>;,)}\]\\]+))`;
  const credentials: [Rule, string, number][] = [
    ["login-token", String.raw`(?:[?&#]|&amp;|\b)token=`, 16],
    ["world-password", String.raw`\bHERDR_WORLD_PASSWORD["']?\s*[:=]\s*`, 1],
    [
      "session-secret",
      String.raw`\b(?:(?:HERDR_WORLD_)?SESSION[_-]?SECRET|sessionSecret|secret)["']?\s*[:=]\s*`,
      16,
    ],
  ];
  for (const [rule, prefix, minimum] of credentials)
    for (const match of line.matchAll(new RegExp(prefix + value, "gi"))) {
      let literal = match[1] ?? match[2] ?? match[3] ?? "";
      try {
        literal = decodeURIComponent(literal);
      } catch {
        /* Inspect the literal when encoding is malformed. */
      }
      // Session state is normally a quoted literal. Unquoted environment
      // secrets must look like encoded key material, not a source expression
      // such as args.sessionSecret or anotherSessionSecretVariable.
      if (
        rule === "session-secret" &&
        match[3] !== undefined &&
        !/^[a-z0-9+/_=-]{32,}$/i.test(literal)
      )
        continue;
      if (
        rule === "world-password" &&
        syntheticWorldPasswordBinding !== undefined &&
        match[3] === syntheticWorldPasswordBinding
      )
        continue;
      if (literal.length >= minimum && !syntheticCredential(literal))
        rules.add(rule);
    }
  return [...rules];
}

/** Metadata has no file-scoped attribution or synthetic binding exceptions. */
export function scanPrivacyText(
  text: string,
  source: string,
  dependabot = false,
): PrivacyFinding[] {
  return text.split(/\r?\n/).flatMap((line, index) => {
    // GitHub publishes these identities in bot signoffs and human coauthors.
    // Permit only the email value in metadata; all other rules still apply.
    const publicEmails = new Set(
      emailMatches(line)
        .filter((match) =>
          dependabot
            ? dependabotMetadataEmails.has(match[0].toLowerCase())
            : match[0].toLowerCase() === ["support", "github.com"].join("@") ||
              match[1].toLowerCase() === "users.noreply.github.com",
        )
        .map((match) => match[0].toLowerCase()),
    );
    return privacyRules(line, publicEmails).map((rule) => ({
      file: source,
      line: index + 1,
      rule,
    }));
  });
}

export function formatPrivacyFinding(finding: PrivacyFinding): string {
  // Escape control characters and suppress sensitive filenames as well.
  const file = privacyRules(finding.file).length
    ? "[redacted-path]"
    : finding.file;
  const commit = finding.commit ? `commit ${finding.commit} ` : "";
  return `${commit}${JSON.stringify(file)}:${finding.line}: privacy/${finding.rule}`;
}

function git(cwd: string, args: string[]): string {
  // Capture stderr: Git errors may contain private paths or file contents.
  return execFileSync(
    "git",
    ["-c", "core.fsmonitor=false", "--literal-pathspecs", ...args],
    {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 64 * 1024 * 1024,
    },
  );
}
function commitId(cwd: string, ref: string): string {
  return git(cwd, [
    "rev-parse",
    "--verify",
    "--end-of-options",
    `${ref}^{commit}`,
  ]).trim();
}
function mainBaseline(cwd: string): string | null {
  try {
    return commitId(cwd, "refs/remotes/origin/main");
  } catch {
    return null;
  }
}

function publishedAttribution(cwd: string, main: string | null): Set<string> {
  if (main) {
    try {
      return new Set(
        emailMatches(
          git(cwd, ["show", `${main}:${publishedAttributionFile}`]),
        ).map((match) => match[0].toLowerCase()),
      );
    } catch {
      /* No published attribution: keep the email rule strict. */
    }
  }
  return new Set();
}

function addedLines(diff: string): Map<number, string> {
  const lines = new Map<number, string>();
  let line = 0;
  let inHunk = false;
  for (const text of diff.split("\n")) {
    const hunk = text.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      line = Number(hunk[1]);
      inHunk = true;
    } else if (inHunk && text.startsWith("+")) lines.set(line++, text.slice(1));
    else if (inHunk && text.startsWith(" ")) line++;
  }
  return lines;
}

/** One Git read per parent, including binary entries and literal unusual paths. */
function parentAdditions(cwd: string, parent: string, commit: string) {
  const diff = git(cwd, [
    "diff",
    "--no-color",
    "--no-ext-diff",
    "--no-textconv",
    "--no-renames",
    "--numstat",
    "-z",
    "--patch",
    "--unified=0",
    parent,
    commit,
    "--",
  ]);
  if (!diff) return new Map<string, Map<number, string>>();
  const boundary = diff.indexOf("\0\0");
  if (boundary < 0) throw new Error("Privacy diff has no path inventory");
  // Numstat's NUL-delimited paths are literal, unlike quoted patch headers.
  const files = diff
    .slice(0, boundary)
    .split("\0")
    .map((entry) => {
      const name = /^[\d-]+\t[\d-]+\t([\s\S]*)$/.exec(entry)?.[1];
      if (name === undefined)
        throw new Error("Privacy diff has an invalid path");
      return name;
    });
  const patches = diff
    .slice(boundary + 2)
    .split(/^diff --git /m)
    .slice(1);
  if (files.length !== patches.length)
    throw new Error("Privacy diff path/patch inventory mismatch");
  return new Map(
    files.map((file, index) => [file, addedLines(patches[index]!)]),
  );
}

/** Exit 0 is yes and exit 1 is no; any other Git failure still throws. */
function gitYes(cwd: string, args: string[]): boolean {
  try {
    git(cwd, args);
    return true;
  } catch (error) {
    if ((error as { status?: unknown }).status === 1) return false;
    throw error;
  }
}

/** Owner-approved #1017: upstream owns messages reachable from its frozen source.
 * Read the candidate's committed record, never a moving remote or working file.
 * Require a real integration second parent before trusting its ancestry.
 * #1528: a recorded source outside this history (a squash-merged sync, or an
 * absent commit) brings no Roamgate messages, so nothing is exempt. */
function roamgateHistory(cwd: string, head: string): Set<string> {
  if (!git(cwd, ["ls-tree", head, "--", "UPSTREAM.md"]).trim())
    return new Set();
  const record = git(cwd, ["show", `${head}:UPSTREAM.md`]);
  const source = record.match(
    /^- Roamgate source:[^\n]*(?:\n[ \t]+[^\n]*)*/m,
  )?.[0];
  if (!source) return new Set();
  const parent = source.match(/`([0-9a-f]{40})`/)?.[1];
  if (!parent) throw new Error("Invalid frozen Roamgate source");
  if (
    !gitYes(cwd, ["rev-parse", "--verify", "--quiet", `${parent}^{commit}`]) ||
    !gitYes(cwd, ["merge-base", "--is-ancestor", parent, head])
  )
    return new Set();
  const upstream = commitId(cwd, parent);
  const integrated = git(cwd, [
    "rev-list",
    "--min-parents=2",
    "--parents",
    `${upstream}..${head}`,
  ])
    .split("\n")
    .some((line) => line.split(" ")[2] === upstream);
  if (!integrated)
    throw new Error("Roamgate source is not an integration parent");
  return new Set(git(cwd, ["rev-list", upstream]).trim().split("\n"));
}

/** Scan World identities/messages and additions absent from every parent of each introduced commit.
 * A net tree diff would miss a leak deleted later in the very same push. */
export function scanPrivacyRange(
  cwd: string,
  base: string | string[] | null,
  head: string,
  dependabot = false,
): PrivacyFinding[] {
  const after = commitId(cwd, head);
  const before = (Array.isArray(base) ? base : base === null ? [] : [base]).map(
    (ref) => commitId(cwd, ref),
  );
  const commits = git(cwd, [
    "rev-list",
    "--reverse",
    "--topo-order",
    after,
    ...(before.length ? ["--not", ...before] : []),
  ])
    .trim()
    .split("\n")
    .filter(Boolean);
  const emptyTree = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
  const findings: PrivacyFinding[] = [];
  const main = mainBaseline(cwd);
  // On a main push checkout's remote ref already points at the new head.
  // Only its prior baseline may approve attribution, never this push's additions.
  const attributionBase =
    main === after
      ? (before.find((revision) => revision !== after) ?? null)
      : main;
  const publishedEmails = new Set([
    ...publishedAttribution(cwd, attributionBase),
    ...reviewedAttributionEmails,
  ]);
  const upstreamMessages = roamgateHistory(cwd, after);
  for (const commit of commits) {
    if (!upstreamMessages.has(commit)) {
      // Read raw identities (%ae/%ce), so mailmap aliases cannot hide an address.
      const [author, committer, ...message] = git(cwd, [
        "show",
        "--no-patch",
        "--format=%ae%x00%ce%x00%B",
        commit,
      ]).split("\0");
      for (const [field, address] of [
        ["author", author!],
        ["committer", committer!],
      ] as const)
        if (
          !/^(?:\d+\+[a-z0-9-]+(?:\[bot\])?@users\.noreply\.github\.com|noreply@github\.com)$/i.test(
            address,
          ) &&
          !reviewedAttributionEmails.has(address.toLowerCase())
        )
          findings.push({
            file: `commit ${field}`,
            line: 1,
            rule: "email",
            commit,
          });
      for (const finding of scanPrivacyText(
        message.join("\0"),
        "commit message",
        dependabot,
      ))
        findings.push({ ...finding, commit });
    }
    const parents = git(cwd, ["rev-list", "--parents", "-n", "1", commit])
      .trim()
      .split(" ")
      .slice(1);
    if (!parents.length) parents.push(emptyTree);
    const [first, ...others] = parents.map((parent) =>
      parentAdditions(cwd, parent, commit),
    );
    for (const [file, additions] of first!) {
      // Merge additions must be absent from every parent, as before.
      for (const other of others)
        for (const line of additions.keys())
          if (!other.get(file)?.has(line)) additions.delete(line);
      for (const [line, text] of additions)
        for (const rule of privacyRules(
          text,
          file === publishedAttributionFile ? publishedEmails : undefined,
          syntheticWorldPasswordBindings.get(file),
        ))
          if (
            !reviewedHistoricalPrivacyFinding(
              commit,
              git(cwd, ["rev-parse", `${commit}:${file}`]).trim(),
              file,
              line,
              rule,
            )
          )
            findings.push({ file, line, rule, commit });
    }
  }
  return findings;
}

function exactSha(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f]{40}$/.test(value))
    throw new Error("Invalid revision");
  return value;
}
const zero = "0".repeat(40);
function pushBaseline(cwd: string, before: string, after: string): string[] {
  const main = mainBaseline(cwd);
  if (before !== zero) {
    try {
      const prior = commitId(cwd, before);
      git(cwd, ["merge-base", "--is-ancestor", prior, after]);
      // Main's published commits must not be re-scanned when a branch syncs it.
      return [prior, ...(main && main !== after ? [main] : [])];
    } catch {
      /* Force pushes may leave the old head outside checkout's refs. */
    }
  }
  return main ? [main] : [];
}
type PrivacyRange = [string | string[] | null, string];
type PrivacyRequest = {
  ranges: PrivacyRange[];
  findings?: PrivacyFinding[];
  dependabot?: boolean;
};
/** Pre-push scans the intended description (`HERDR_WORLD_PR_BODY`) or the
 * existing PR's, plus the existing title. With no PR or no `gh` access there is
 * nothing remote to scan; Privacy CI rescans metadata on every PR event. */
function prePushMetadata(cwd: string): PrivacyFinding[] {
  let pull: { title?: string; body?: string } = {};
  try {
    pull = JSON.parse(
      execFileSync("gh", ["pr", "view", "--json", "title,body"], {
        cwd,
        encoding: "utf8",
        timeout: 15_000,
        stdio: ["ignore", "pipe", "ignore"],
      }),
    );
  } catch {}
  const file = process.env.HERDR_WORLD_PR_BODY;
  return [
    ...scanPrivacyText(pull.title ?? "", "PR title"),
    ...scanPrivacyText(
      file ? readFileSync(file, "utf8") : (pull.body ?? ""),
      "PR body",
    ),
  ];
}
function request(cwd: string, args: string[]): PrivacyRequest {
  if (!args.length) return { ranges: [[mainBaseline(cwd), "HEAD"]] };
  if (args[0] === "--range" && args.length === 3)
    return { ranges: [[args[1], args[2]]] };
  if (args[0] === "--event" && args.length === 2) {
    const event = JSON.parse(readFileSync(args[1], "utf8"));
    const dependabot = isDependabotPullRequest(event);
    if (event.pull_request) {
      // Queued events can name an old base after the candidate syncs main.
      // Published main history is not introduced by this PR.
      const base = exactSha(event.pull_request.base?.sha);
      const main = mainBaseline(cwd);
      return {
        dependabot,
        ranges: [
          [
            [base, ...(main ? [main] : [])],
            exactSha(event.pull_request.head?.sha),
          ],
        ],
        findings: [
          ...scanPrivacyText(
            event.pull_request.title ?? "",
            "PR title",
            dependabot,
          ),
          ...scanPrivacyText(
            event.pull_request.body ?? "",
            "PR body",
            dependabot,
          ),
        ],
      };
    }
    const after = exactSha(event.after);
    const before = exactSha(event.before);
    return {
      ranges: after === zero ? [] : [[pushBaseline(cwd, before, after), after]],
    };
  }
  if (args[0] === "--pre-push" && args.length === 2) {
    const rows = readFileSync(args[1], "utf8").trim();
    const ranges: PrivacyRange[] = !rows
      ? [[mainBaseline(cwd), "HEAD"]]
      : rows.split("\n").flatMap((row): PrivacyRange[] => {
          const fields = row.trim().split(/\s+/);
          if (fields.length !== 4) throw new Error("Invalid push input");
          const after = exactSha(fields[1]);
          const before = exactSha(fields[3]);
          return after === zero
            ? []
            : [[pushBaseline(cwd, before, after), after]];
        });
    return { ranges, findings: prePushMetadata(cwd) };
  }
  throw new Error("Invalid arguments");
}

if (import.meta.main) {
  try {
    const cwd = process.cwd();
    const input = request(cwd, process.argv.slice(2));
    const findings = input.findings ?? [];
    for (const [base, head] of input.ranges)
      findings.push(...scanPrivacyRange(cwd, base, head, input.dependabot));
    for (const finding of findings)
      console.error(formatPrivacyFinding(finding));
    if (findings.length) {
      console.error(
        "Privacy check failed. Replace private values with reviewed synthetic data before pushing.",
      );
      process.exitCode = 1;
    } else console.info("Privacy check passed.");
  } catch {
    console.error(
      "Privacy check could not scan all requested commits or metadata. Ensure complete Git history and readable inputs are available; refusing to pass.",
    );
    process.exitCode = 1;
  }
}
