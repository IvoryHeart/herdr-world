import {
  reviewedAttributionEmails,
  reviewedHistoricalPrivacyFinding,
} from "./privacy-allowlist";
import { expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  privacyRules,
  scanPrivacyRange,
  scanPrivacyText,
} from "./check-privacy";
import { checkPrBody, checkPrBodyEvent } from "./check-pr-body";

// Assemble disallowed fixtures so these regressions obey the publication rule.
const ip = (...parts: number[]) => parts.join(".");
const secret = Array.from({ length: 64 }, (_, i) => (i % 16).toString(16)).join(
  "",
);
const home = ["", "home", "operator", "report.md"].join("/");
const email = ["operator", "mail-provider.com"].join("@");
const noreply = ["12345+example-user", "users.noreply.github.com"].join("@");
const tailnet = ["desktop", "private-tailnet", "ts", "net"].join(".");
const login = `https://world.example/login?token=${secret}`;
const metadataCases = [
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

test("ordinary Claude prose, human coauthors and unrelated links remain allowed", () => {
  for (const text of [
    "Document Claude Code usage and session recovery.",
    "https://claude.ai/code and https://claude.ai/docs/session_fixture",
    "https://other.example/code/session_fixture",
    "Co-Authored-By: Example <example@example.invalid>",
    "Discuss the Claude-Session field and generated code.",
  ])
    expect(privacyRules(text)).toEqual([]);
});

test("Claude markers accept common casing and footer formatting", () => {
  for (const [rule, text] of [
    [
      "claude-session-link",
      ["https://CLAUDE.AI", "code", "session_fixture-123?x=1"].join("/"),
    ],
    [
      "claude-session-trailer",
      ["  cLaUdE", "sEsSiOn: fixture-123\r"].join("-"),
    ],
    [
      "claude-code-footer",
      ["🤖 Generated with", "[Claude Code](https://claude.ai/code)"].join(" "),
    ],
    [
      "claude-coauthor",
      ["  co-authored-by:", "cLaUdE <claude@example.invalid>"].join(" "),
    ],
  ] as const)
    expect(privacyRules(text)).toContain(rule);
});

for (const address of [
  ip(10, 0, 0, 0),
  ip(10, 255, 255, 255),
  ip(172, 16, 0, 0),
  ip(172, 31, 255, 255),
  ip(192, 168, 0, 0),
  ip(192, 168, 255, 255),
  ip(100, 64, 0, 0),
  ip(100, 127, 255, 255),
]) {
  test(`rejects private address case ${address.split(".")[0]}`, () => {
    expect(privacyRules(`url=http://${address}:1234/`)).toContain("private-ip");
  });
}

test("rejects tailnet IPv6, tailnet hosts, home paths and personal email", () => {
  const v6 = ["fd7a", "115c", "a1e0", "", "1234"].join(":");
  for (const value of [
    v6,
    v6.toUpperCase(),
    ["fd7a", "115c", "a1e0", "1", "2", "3", "4", "5"].join(":"),
  ])
    expect(privacyRules(value)).toContain("tailnet-ipv6");
  expect(privacyRules(`https://${tailnet}/`)).toContain("tailnet-host");
  expect(privacyRules(home)).toContain("home-path");
  expect(privacyRules(home.slice(0, home.lastIndexOf("/")))).toContain(
    "home-path",
  );
  expect(
    privacyRules(["", "Users", "Example Operator", "report.md"].join("/")),
  ).toContain("home-path");
  expect(privacyRules(`host_${ip(10, 1, 2, 3)}_preview`)).toContain(
    "private-ip",
  );
  expect(
    privacyRules(["", "Users", "operator", "report.md"].join("/")),
  ).toContain("home-path");
  expect(privacyRules(email)).toContain("email");
  expect(privacyRules(["person", "example.com.evil.org"].join("@"))).toContain(
    "email",
  );
});

test("rejects login tokens, literal passwords and session signing state", () => {
  expect(privacyRules(login)).toContain("login-token");
  expect(
    privacyRules(`https://world.example/?a=1&amp;token=${secret}`),
  ).toContain("login-token");
  for (const value of ["hunter2", secret, "short"]) {
    expect(privacyRules(`HERDR_WORLD_PASSWORD=${value}`)).toContain(
      "world-password",
    );
    expect(privacyRules(`HERDR_WORLD_PASSWORD='${value}'`)).toContain(
      "world-password",
    );
  }
  for (const key of [
    "SESSION_SECRET",
    "sessionSecret",
    "session_secret",
    "session-secret",
    "secret",
  ]) {
    expect(privacyRules(`"${key}": "${secret}"`)).toContain("session-secret");
  }
});

test("dependency versions are not emails, but numeric email labels remain covered", () => {
  expect(
    privacyRules('"react-dom@19.3.1": "patches/react-dom@19.3.1.patch"'),
  ).toEqual([]);
  expect(privacyRules('"@scope/pkg@1.2.3-beta.4.patch"')).toEqual([]);
  expect(
    privacyRules(["operator", "19.mail-provider.com"].join("@")),
  ).toContain("email");
});

test("only reserved domains, public/documentation addresses and explicit placeholders pass", () => {
  for (const value of [
    "192.0.2.1",
    "198.51.100.2",
    "203.0.113.3",
    "2001:db8::1",
    "127.0.0.1",
    "172.15.255.255",
    "172.32.0.0",
    "100.63.255.255",
    "100.128.0.0",
    "11.0.0.1",
    "someone@example.com",
    "someone@sub.example.org",
    "person@example.net",
    "person@example",
    "person@fixture.invalid",
    "person@fixture.test",
    "person@localhost",
    "/home/<user>/report.md",
    "/Users/<username>/report.md",
    "/home/example/report.md",
    "?token=<token>",
    "?token=${token}",
    "?token=" + "a".repeat(64),
    "HERDR_WORLD_PASSWORD=<password>",
    "HERDR_WORLD_PASSWORD=${PASSWORD}",
    "HERDR_WORLD_PASSWORD=example",
    'sessionSecret: "a".repeat(64)',
    '"secret": "' + "b".repeat(64) + '"',
    "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1",
    "sessionSecret: args.sessionSecret",
    "sessionSecret: config.sessionSecret",
    "const SESSION_SECRET = anotherSessionSecretVariable;",
  ])
    expect(privacyRules(value)).toEqual([]);
  // A placeholder elsewhere in the line cannot authorize the actual value.
  expect(privacyRules(`example ${login}`)).toContain("login-token");
  expect(privacyRules(`example ${email}`)).toContain("email");
});

type RepositoryFixture = {
  root: string;
  git: (...args: string[]) => string;
  commit: (content: string, path?: string) => string;
  base: string;
};
function repository(run: (fixture: RepositoryFixture) => void) {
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

const script = join(import.meta.dir, "check-privacy.ts");
function cli(root: string, args: string[]) {
  return spawnSync(process.execPath, [script, ...args], {
    cwd: root,
    encoding: "utf8",
    env: process.env,
  });
}

for (const fields of [["author"], ["committer"], ["author", "committer"]]) {
  test(`commit identity checks reject ${fields.join(" and ")} without disclosing addresses`, () =>
    repository(({ root, git, base }) => {
      const commits = fields.map((field) => {
        git(
          "-c",
          `${field}.email=${email}`,
          "commit",
          "--allow-empty",
          "-qm",
          "Unsafe identity",
        );
        return { field, commit: git("rev-parse", "HEAD") };
      });
      git("commit", "--allow-empty", "-qm", "Later safe identity");
      const head = git("rev-parse", "HEAD");
      expect(scanPrivacyRange(root, base, head)).toEqual(
        commits.map(({ field, commit }) => ({
          file: `commit ${field}`,
          line: 1,
          rule: "email",
          commit,
        })),
      );
      const refs = join(root, "refs");
      writeFileSync(
        refs,
        `refs/heads/topic ${head} refs/heads/topic ${base}\n`,
      );
      const event = join(root, "event.json");
      writeFileSync(event, JSON.stringify({ before: base, after: head }));
      for (const args of [
        [],
        ["--range", base, head],
        ["--pre-push", refs],
        ["--event", event],
      ]) {
        const result = cli(root, args);
        expect(result.status).toBe(1);
        for (const { field, commit } of commits)
          expect(result.stderr).toContain(
            `commit ${commit} "commit ${field}":1: privacy/email`,
          );
        expect(result.stderr).not.toContain(email);
        expect(result.stdout).not.toContain(email);
      }
    }));
}

test("commit identity checks accept GitHub noreply, bots and reviewed attribution", () =>
  repository(({ root, git, base }) => {
    for (const address of [
      noreply,
      noreply.toUpperCase(),
      ["noreply", "github.com"].join("@"),
      ["49699333+dependabot[bot]", "users.noreply.github.com"].join("@"),
      ["41898282+github-actions[bot]", "users.noreply.github.com"].join("@"),
      ...reviewedAttributionEmails,
    ]) {
      git("config", "user.email", address);
      git("commit", "--allow-empty", "-qm", "Reviewed identity");
    }
    expect(scanPrivacyRange(root, base, "HEAD")).toEqual([]);
    const result = cli(root, []);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
  }));

test("commit identity checks do not inherit text or published license email exceptions", () =>
  repository(({ root, git, base, commit }) => {
    commit(`${email}\n`, "DEPENDENCY_LICENSES.md");
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    const baseline = git("rev-parse", "HEAD");
    const commits = [
      email,
      "example@example.invalid",
      ["support", "github.com"].join("@"),
      ["12345+example-user", "sub.users.noreply.github.com"].join("@"),
      ["12345+example-user", "users.noreply.github.com.evil.org"].join("@"),
    ].map((address) => {
      git("config", "user.email", address);
      git("commit", "--allow-empty", "-qm", "Unreviewed identity");
      return git("rev-parse", "HEAD");
    });
    expect(scanPrivacyRange(root, baseline, "HEAD")).toEqual(
      commits.flatMap((commit) =>
        ["author", "committer"].map((field) => ({
          file: `commit ${field}`,
          line: 1,
          rule: "email",
          commit,
        })),
      ),
    );
    expect(scanPrivacyRange(root, base, baseline)).not.toEqual([]);
  }));

test("commit identity checks leave accepted main history outside the scanned range", () =>
  repository(({ root, git, commit }) => {
    git("config", "user.email", email);
    const baseline = commit("Accepted main history\n");
    git("update-ref", "refs/remotes/origin/main", baseline);
    git("config", "user.email", noreply);
    const head = commit("Safe branch change\n");
    expect(scanPrivacyRange(root, baseline, head)).toEqual([]);
    expect(cli(root, []).status).toBe(0);
  }));

test("commit identity checks exempt frozen Roamgate authors but scan the integration commit", () =>
  repository((fixture) => {
    const { root, git, base, commit } = fixture;
    git("checkout", "-q", "-b", "roamgate");
    git("config", "user.email", email);
    commit("Safe upstream content\n", "upstream.md");
    const upstream = git("rev-parse", "HEAD");
    git("checkout", "-q", "main");
    git("config", "user.email", noreply);
    commit(`- Roamgate source: \`${upstream}\`\n`, "UPSTREAM.md");
    git("merge", "-q", "--no-ff", "--no-edit", upstream);
    expect(scanPrivacyRange(root, base, "HEAD")).toEqual([]);
    expect(cli(root, []).status).toBe(0);
    git("-c", `committer.email=${email}`, "commit", "--amend", "--no-edit");
    const merge = git("rev-parse", "HEAD");
    expect(scanPrivacyRange(root, base, merge)).toEqual([
      { file: "commit committer", line: 1, rule: "email", commit: merge },
    ]);
    const result = cli(root, []);
    expect(result.status).toBe(1);
    expect(result.stderr).not.toContain(email);
  }));

function integrateRoamgate(
  { git, commit }: RepositoryFixture,
  content = "Safe upstream file\n",
) {
  const message = [
    "Upstream fixture",
    "",
    ...metadataCases.map(([, value]) => value),
  ].join("\n");
  git("checkout", "-q", "-b", "roamgate");
  git("commit", "--allow-empty", "-qm", message);
  const ancestor = git("rev-parse", "HEAD");
  commit(content, "upstream.md");
  git("commit", "--amend", "-qm", message);
  const upstream = git("rev-parse", "HEAD");
  git("checkout", "-q", "main");
  commit(
    `# Upstreams\n\n- Roamgate source: main after v0.0.1,\n  \`${upstream}\` following \`${ancestor}\`.\n`,
    "UPSTREAM.md",
  );
  git("merge", "-q", "--no-ff", "--no-edit", upstream);
  return { message, ancestor, upstream, head: git("rev-parse", "HEAD") };
}

test("recorded Roamgate ancestry exempts messages while identical World messages fail", () =>
  repository((fixture) => {
    const { root, git, base } = fixture;
    const { message, head } = integrateRoamgate(fixture);
    const refs = join(root, "refs");
    const event = join(root, "event.json");
    const inputs = (after: string) => {
      writeFileSync(
        refs,
        `refs/heads/topic ${after} refs/heads/topic ${base}\n`,
      );
      writeFileSync(event, JSON.stringify({ before: base, after }));
      return [
        ["--range", base, after],
        ["--pre-push", refs],
        ["--event", event],
      ];
    };
    expect(scanPrivacyRange(root, base, head)).toEqual([]);
    for (const args of inputs(head)) expect(cli(root, args).status).toBe(0);

    git("commit", "--allow-empty", "-qm", message);
    const world = git("rev-parse", "HEAD");
    expect(scanPrivacyRange(root, base, world)).toEqual(
      metadataCases.map(([rule], index) => ({
        file: "commit message",
        line: index + 3,
        rule,
        commit: world,
      })),
    );
    for (const args of inputs(world)) {
      const result = cli(root, args);
      expect(result.status).toBe(1);
      for (const [rule, value] of metadataCases) {
        expect(result.stderr).toContain(`privacy/${rule}`);
        expect(result.stderr).not.toContain(value);
      }
    }
  }));

test("Roamgate file contents remain scanned even when removed before the candidate", () =>
  repository((fixture) => {
    const { root, base, commit } = fixture;
    const { upstream } = integrateRoamgate(
      fixture,
      metadataCases.map(([, value]) => value).join("\n"),
    );
    const head = commit("Removed upstream fixture values\n", "upstream.md");
    expect(scanPrivacyRange(root, base, head)).toEqual(
      metadataCases.map(([rule], index) => ({
        file: "upstream.md",
        line: index + 1,
        rule,
        commit: upstream,
      })),
    );
  }));

test("Roamgate message approval never exempts identical PR titles or bodies", () =>
  repository((fixture) => {
    const { root, base } = fixture;
    const { message, head } = integrateRoamgate(fixture);
    const event = join(root, "event.json");
    for (const field of ["title", "body"]) {
      writeFileSync(
        event,
        JSON.stringify({
          action: "edited",
          pull_request: {
            base: { sha: base },
            head: { sha: head },
            title: "Safe title",
            body: "Safe body",
            [field]: message,
          },
        }),
      );
      const result = cli(root, ["--event", event]);
      expect(result.status).toBe(1);
      for (const [rule, value] of metadataCases) {
        expect(result.stderr).toContain(`privacy/${rule}`);
        expect(result.stderr).not.toContain(value);
      }
      expect(result.stderr).not.toContain('"commit message"');
    }
  }));

test("only the committed Roamgate record controls the message exemption", () =>
  repository((fixture) => {
    const { root, git, base } = fixture;
    const { message, upstream, head } = integrateRoamgate(fixture);
    git("commit", "--allow-empty", "-qm", message);
    const world = git("rev-parse", "HEAD");
    writeFileSync(
      join(root, "UPSTREAM.md"),
      `- Roamgate source: \`${world}\`\n`,
    );
    expect(
      scanPrivacyRange(root, base, world).every((f) => f.commit === world),
    ).toBe(true);
    // A checkout of another revision must not control an explicit range either.
    git("restore", "UPSTREAM.md");
    git("checkout", "-q", "--detach", base);
    expect(scanPrivacyRange(root, base, head)).toEqual([]);
    expect(
      scanPrivacyRange(root, base, upstream).some(
        (f) => f.file === "commit message",
      ),
    ).toBe(true);
  }));

test("an ancestor Roamgate source that is no integration parent fails closed", () =>
  repository((fixture) => {
    const { root, base, commit } = fixture;
    integrateRoamgate(fixture);
    const head = commit(`- Roamgate source: \`${base}\`\n`, "UPSTREAM.md");
    expect(() => scanPrivacyRange(root, base, head)).toThrow();
    const result = cli(root, ["--range", base, head]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("could not scan all requested commits");
  }));

test("a recorded Roamgate source outside the history exempts nothing (#1528)", () =>
  repository((fixture) => {
    const { root, git, base, commit } = fixture;
    const message = [
      "Upstream fixture",
      "",
      ...metadataCases.map(([, value]) => value),
    ].join("\n");
    git("checkout", "-q", "-b", "roamgate");
    git("commit", "--allow-empty", "-qm", message);
    commit("Safe upstream file\n", "upstream.md");
    git("commit", "--amend", "-qm", message);
    const upstream = git("rev-parse", "HEAD");
    git("checkout", "-q", "main");
    // A squash-merged sync: the record names a source main never contains.
    git("merge", "-q", "--squash", upstream);
    writeFileSync(
      join(root, "UPSTREAM.md"),
      `# Upstreams\n\n- Roamgate source: main after v0.0.1,\n  \`${upstream}\`.\n`,
    );
    git("add", "--", "UPSTREAM.md");
    git("-c", "core.hooksPath=/dev/null", "commit", "-qm", "Squashed sync");
    const squashed = git("rev-parse", "HEAD");
    expect(
      spawnSync("git", ["merge-base", "--is-ancestor", upstream, squashed], {
        cwd: root,
      }).status,
    ).toBe(1);
    expect(scanPrivacyRange(root, base, squashed)).toEqual([]);
    expect(cli(root, ["--range", base, squashed]).status).toBe(0);
    // Later pushes on top of that main still scan their own World messages.
    git("update-ref", "refs/remotes/origin/main", squashed);
    git("checkout", "-q", "-b", "topic");
    commit("Safe topic change\n");
    expect(scanPrivacyRange(root, squashed, "HEAD")).toEqual([]);
    git("commit", "--allow-empty", "-qm", message);
    const world = git("rev-parse", "HEAD");
    expect(scanPrivacyRange(root, squashed, world)).toEqual(
      metadataCases.map(([rule], index) => ({
        file: "commit message",
        line: index + 3,
        rule,
        commit: world,
      })),
    );
    expect(cli(root, ["--range", squashed, world]).status).toBe(1);
    // An absent source object exempts nothing and still scans every message.
    const absent = commit(
      `- Roamgate source: \`${"f".repeat(40)}\`\n`,
      "UPSTREAM.md",
    );
    expect(
      scanPrivacyRange(root, squashed, absent).filter(
        (finding) => finding.file === "commit message",
      ),
    ).toEqual(
      metadataCases.map(([rule], index) => ({
        file: "commit message",
        line: index + 3,
        rule,
        commit: world,
      })),
    );
  }));

test("merging later Roamgate history does not advance the frozen message exemption", () =>
  repository((fixture) => {
    const { root, git, base } = fixture;
    const { message } = integrateRoamgate(fixture);
    git("checkout", "-q", "roamgate");
    git("commit", "--allow-empty", "-qm", message);
    const later = git("rev-parse", "HEAD");
    git("checkout", "-q", "main");
    git("merge", "-q", "--no-ff", "--no-edit", later);
    const findings = scanPrivacyRange(root, base, "HEAD");
    expect(findings.map((finding) => finding.rule)).toEqual(
      metadataCases.map(([rule]) => rule),
    );
    expect(findings.every((finding) => finding.commit === later)).toBe(true);
  }));

const publicGitHubEmails = [
  ["support", "github.com"].join("@"),
  ["12345+example-user", "users.noreply.github.com"].join("@"),
  ["example-user", "users.noreply.github.com"].join("@"),
  ["49699333+dependabot[bot]", "users.noreply.github.com"].join("@"),
];

for (const [index, address] of publicGitHubEmails.entries()) {
  test(`public GitHub identity ${index} passes commit and PR metadata scans`, () =>
    repository(({ root, git, base }) => {
      const message = [
        "Bump example-package from 1.0.0 to 1.0.1",
        "",
        `Signed-off-by: dependabot[bot] <${publicGitHubEmails[0]}>`,
        `Co-authored-by: Example <${address}>`,
      ].join("\n");
      git(
        "-c",
        "core.hooksPath=/dev/null",
        "commit",
        "--allow-empty",
        "-qm",
        message,
      );
      const head = git("rev-parse", "HEAD");
      const refs = join(root, "refs");
      writeFileSync(
        refs,
        `refs/heads/topic ${head} refs/heads/topic ${base}\n`,
      );
      const event = join(root, "event.json");
      writeFileSync(event, JSON.stringify({ before: base, after: head }));
      for (const args of [
        ["--range", base, head],
        ["--pre-push", refs],
        ["--event", event],
      ]) {
        const result = cli(root, args);
        expect(result.status).toBe(0);
        expect(result.stderr).toBe("");
      }
      writeFileSync(
        event,
        JSON.stringify({
          action: "edited",
          pull_request: {
            base: { sha: base },
            head: { sha: head },
            title: address,
            body: message,
          },
        }),
      );
      expect(cli(root, ["--event", event]).status).toBe(0);
      expect(checkPrBodyEvent(event, root).join("\n")).not.toContain(
        "privacy/",
      );
      const bodyFile = join(root, "body.md");
      writeFileSync(bodyFile, message);
      expect(checkPrBody(bodyFile, root).join("\n")).not.toContain("privacy/");
    }));
}

test("public GitHub identities never exempt other metadata or file-content leaks", () => {
  for (const address of publicGitHubEmails) {
    for (const [rule, value] of metadataCases)
      for (const text of [`${address}\n${value}`, `${value} (${address})`])
        expect(scanPrivacyText(text, "PR body").map((f) => f.rule)).toContain(
          rule,
        );
    expect(
      scanPrivacyText(
        ["Co-authored-by:", `Claude <${address}>`].join(" "),
        "commit message",
      ).map((f) => f.rule),
    ).toContain("claude-coauthor");
  }
  repository(({ root, base, commit }) => {
    const head = commit(publicGitHubEmails.slice(0, 3).join("\n"));
    expect(scanPrivacyRange(root, base, head).map((f) => f.rule)).toEqual([
      "email",
      "email",
      "email",
    ]);
  });
});

test("metadata email exceptions require exact public GitHub identities", () => {
  for (const address of [
    email,
    ["operator", "github.com"].join("@"),
    ["support", "sub.github.com"].join("@"),
    ["support", "github.com.evil.org"].join("@"),
    ["operator", "sub.users.noreply.github.com"].join("@"),
    ["operator", "users.noreply.github.com.evil.org"].join("@"),
  ])
    expect(
      scanPrivacyText(address, "commit message").map((f) => f.rule),
    ).toContain("email");
});

for (const [rule, value] of metadataCases) {
  test(`commit messages reject ${rule} and identify the commit without its text`, () =>
    repository(({ root, git, base }) => {
      git(
        "-c",
        "core.hooksPath=/dev/null",
        "commit",
        "--allow-empty",
        "-qm",
        `Safe summary\n\n${value}`,
      );
      const bad = git("rev-parse", "HEAD");
      git(
        "-c",
        "core.hooksPath=/dev/null",
        "commit",
        "--allow-empty",
        "-qm",
        "Later clean message",
      );
      const head = git("rev-parse", "HEAD");
      const refs = join(root, "refs");
      writeFileSync(
        refs,
        `refs/heads/topic ${head} refs/heads/topic ${base}\n`,
      );
      const event = join(root, "event.json");
      writeFileSync(event, JSON.stringify({ before: base, after: head }));
      for (const args of [
        ["--range", base, head],
        ["--pre-push", refs],
        ["--event", event],
      ]) {
        const result = cli(root, args);
        expect(result.status).toBe(1);
        expect(result.stderr).toContain(
          `commit ${bad} "commit message":3: privacy/${rule}`,
        );
        expect(result.stderr).not.toContain(value);
        expect(result.stdout).not.toContain(value);
      }
    }));

  test(`PR titles and bodies reject ${rule}, including description-only edits`, () =>
    repository(({ root, base }) => {
      const event = join(root, "event.json");
      for (const field of ["title", "body"]) {
        writeFileSync(
          event,
          JSON.stringify({
            action: "edited",
            pull_request: {
              base: { sha: base },
              head: { sha: base },
              title: "Safe title",
              body: null,
              [field]: `Safe first line\n${value}`,
            },
          }),
        );
        const result = cli(root, ["--event", event]);
        expect(result.status).toBe(1);
        expect(result.stderr).toContain(`"PR ${field}":2: privacy/${rule}`);
        expect(result.stderr).not.toContain(value);
        expect(result.stdout).not.toContain(value);
        expect(checkPrBodyEvent(event, root)).toContain(
          `"PR ${field}":2: privacy/${rule}`,
        );
      }
      const bodyFile = join(root, "body.md");
      writeFileSync(bodyFile, `Safe first line\n<!--\n${value}\n-->\n`);
      const problems = checkPrBody(bodyFile, root);
      expect(problems).toContain(`"PR body":3: privacy/${rule}`);
      expect(problems.join("\n")).not.toContain(value);
    }));
}

test("the real pre-push hook privacy step blocks intended and existing PR bodies", () =>
  repository(({ root, base }) => {
    const bin = join(root, "bin");
    mkdirSync(bin);
    writeFileSync(
      join(bin, "bun"),
      `#!/bin/sh
case "$1" in
  scripts/check-privacy.ts) shift; exec "$REAL_BUN" "$PRIVACY_SCRIPT" "$@" ;;
  run) [ "$2" = format:check ] && exit 0 ;;
esac
printf '%s\\n' "$*" >> "$DELIVERY_COMMANDS"
`,
      { mode: 0o755 },
    );
    writeFileSync(join(bin, "gh"), '#!/bin/sh\nprintf "%s" "$EXISTING_PR"\n', {
      mode: 0o755,
    });
    const bodyFile = join(root, "body.md");
    const value = metadataCases[0][1];
    writeFileSync(bodyFile, `Safe summary\n${value}\n`);
    for (const leak of ["intended body", "existing body", "existing title"]) {
      const intended = leak === "intended body";
      const result = spawnSync(
        "sh",
        [join(import.meta.dir, "../.githooks/pre-push")],
        {
          cwd: root,
          encoding: "utf8",
          input: `refs/heads/topic ${base} refs/heads/topic ${base}\n`,
          env: {
            ...process.env,
            PATH: `${bin}:${process.env.PATH}`,
            REAL_BUN: process.execPath,
            PRIVACY_SCRIPT: script,
            DELIVERY_COMMANDS: join(root, "delivery-commands"),
            HERDR_WORLD_PR_BODY: intended ? bodyFile : "",
            EXISTING_PR: JSON.stringify({
              title: leak === "existing title" ? value : "Safe title",
              body: leak === "existing body" ? value : "Safe remote body",
            }),
          },
        },
      );
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(
        leak === "existing title" ? '"PR title":1:' : '"PR body":',
      );
      expect(result.stderr).toContain("privacy/claude-session-link");
      expect(result.stderr).not.toContain(value);
      expect(existsSync(join(root, "delivery-commands"))).toBe(false);
    }
  }));

test("release walk allows only its reviewed unquoted synthetic password binding", () =>
  repository(({ root, base, commit }) => {
    const path = "scripts/release-walk/world.py";
    mkdirSync(join(root, "scripts/release-walk"), { recursive: true });
    const fixture = "PASSWORD = 'release-walk-synthetic-password'\n";
    const key = "HERDR_WORLD_PASSWORD";
    const binding = `{'${key}': PASSWORD}\n`;
    const clean = commit(fixture + binding, path);
    expect(scanPrivacyRange(root, base, clean)).toEqual([]);
    const bad = commit(
      fixture +
        binding +
        ["'PASSWORD'", "'hunter2'", "OTHER_PASSWORD"]
          .map((value) => `{'HERDR_WORLD_PASSWORD': ${value}}\n`)
          .join(""),
      path,
    );
    const head = commit(binding);
    expect(scanPrivacyRange(root, base, head)).toEqual([
      { file: path, line: 3, rule: "world-password", commit: bad },
      { file: path, line: 4, rule: "world-password", commit: bad },
      { file: path, line: 5, rule: "world-password", commit: bad },
      { file: "report.md", line: 1, rule: "world-password", commit: head },
    ]);
  }));

test("scans added lines in every commit, including leaks removed before HEAD", () =>
  repository(({ root, base, commit }) => {
    const clean = commit(`Existing legacy context ${home}\nSafe addition\n`);
    expect(scanPrivacyRange(root, base, clean)).toEqual([]);
    commit(`Existing legacy context ${home}\n${login}\n`);
    const removed = commit(`Existing legacy context ${home}\nSafe addition\n`);
    const findings = scanPrivacyRange(root, base, removed);
    expect(findings).toContainEqual(
      expect.objectContaining({
        file: "report.md",
        line: 2,
        rule: "login-token",
      }),
    );
    const result = cli(root, ["--range", base, removed]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("report.md");
    expect(result.stderr).toContain(":2:");
    expect(result.stderr).not.toContain(secret);
    expect(result.stderr).not.toContain(home);
  }));

test("literal Git pathspec characters cannot hide added content", () =>
  repository(({ root, base, commit }) => {
    const path = ":(exclude)report.md";
    const head = commit(`${login}\n`, path);
    expect(scanPrivacyRange(root, base, head)).toContainEqual(
      expect.objectContaining({ file: path, line: 1, rule: "login-token" }),
    );
  }));

test("batched privacy patches retain literal paths, line numbers and deleted leaks", () =>
  repository(({ root, base, git, commit }) => {
    const paths = [
      "with\ttab.md",
      "with\nnewline.md",
      'with"quote.md',
      "unicode-雪.md",
    ];
    for (const path of paths)
      writeFileSync(join(root, path), `Safe\n${login}\n`);
    writeFileSync(join(root, "binary.dat"), Buffer.from(`\0${email}`));
    git("add", "--all");
    git("commit", "-qm", "Add mixed files");
    const introduced = git("rev-parse", "HEAD");
    for (const path of paths) rmSync(join(root, path));
    git("add", "--all");
    git("commit", "-qm", "Remove files");
    const head = commit("Safe final tree\n");
    expect(scanPrivacyRange(root, base, head)).toEqual(
      [...paths].sort().map((file) => ({
        file,
        line: 2,
        rule: "login-token",
        commit: introduced,
      })),
    );
  }));

test("push and PR events scan exact commits; new branches and force pushes stay covered", () =>
  repository(({ root, git, base, commit }) => {
    const bad = commit(`${email}\n`);
    const event = join(root, "event.json");
    for (const payload of [
      { before: base, after: bad },
      { before: "0".repeat(40), after: bad },
      { pull_request: { base: { sha: base }, head: { sha: bad } } },
    ]) {
      writeFileSync(event, JSON.stringify(payload));
      expect(cli(root, ["--event", event]).status).toBe(1);
    }
    git("checkout", "-q", "--detach", base);
    const clean = commit("Safe rewrite\n");
    expect(scanPrivacyRange(root, bad, clean)).toEqual([]);
    expect(scanPrivacyRange(root, clean, bad)).not.toEqual([]);
    writeFileSync(
      event,
      JSON.stringify({ before: "f".repeat(40), after: bad }),
    );
    const missing = cli(root, ["--event", event]);
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain("privacy/email");
    expect(missing.stderr).not.toContain(root);
    writeFileSync(
      event,
      JSON.stringify({ before: "f".repeat(40), after: clean }),
    );
    expect(cli(root, ["--event", event]).status).toBe(0);
    writeFileSync(event, JSON.stringify({ before: bad, after: clean }));
    expect(cli(root, ["--event", event]).status).toBe(0);
    writeFileSync(
      event,
      JSON.stringify({ before: base, after: "f".repeat(40) }),
    );
    expect(cli(root, ["--event", event]).status).toBe(1);
  }));

test("checkout refspec after a force push need not contain the previous head", () =>
  repository(({ root, git, base, commit }) => {
    const previous = commit("Old branch\n");
    const remote = join(root, "remote.git");
    git("init", "--bare", "-q", remote);
    git(
      "push",
      "-q",
      remote,
      `${base}:refs/heads/main`,
      `${previous}:refs/heads/topic`,
    );
    git("checkout", "-q", "--detach", base);
    const clean = commit("Clean rewrite\n");
    git("push", "-q", "--force", remote, `${clean}:refs/heads/topic`);
    const checkout = join(root, "checkout");
    mkdirSync(checkout);
    const fetchedGit = (...args: string[]) => git("-C", checkout, ...args);
    fetchedGit("init", "-q");
    fetchedGit("remote", "add", "origin", remote);
    fetchedGit(
      "fetch",
      "-q",
      "origin",
      "+refs/heads/*:refs/remotes/origin/*",
      "+refs/tags/*:refs/tags/*",
    );
    expect(() => fetchedGit("cat-file", "-e", previous)).toThrow();
    const event = join(root, "event.json");
    writeFileSync(event, JSON.stringify({ before: previous, after: clean }));
    expect(cli(checkout, ["--event", event]).status).toBe(0);
    const bad = commit(`${login}\n`);
    git("push", "-q", "--force", remote, `${bad}:refs/heads/topic`);
    fetchedGit("fetch", "-q", "origin", "+refs/heads/*:refs/remotes/origin/*");
    writeFileSync(event, JSON.stringify({ before: previous, after: bad }));
    const result = cli(checkout, ["--event", event]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("privacy/login-token");
  }));

test("branch pushes and PRs do not reattribute main additions to a merge", () =>
  repository(({ root, git, base, commit }) => {
    commit(`${email}\n`, "upstream.md");
    git(
      "-c",
      "core.hooksPath=/dev/null",
      "commit",
      "--amend",
      "-qm",
      `Published main message\n\n${email}`,
    );
    const upstream = git("rev-parse", "HEAD");
    git("update-ref", "refs/remotes/origin/main", upstream);
    git("checkout", "-q", "-b", "topic", base);
    const prior = commit("Branch change\n", "branch.md");
    git(
      "-c",
      "core.hooksPath=/dev/null",
      "merge",
      "-q",
      "--no-ff",
      "--no-edit",
      upstream,
    );
    const head = git("rev-parse", "HEAD");
    expect(scanPrivacyRange(root, upstream, head)).toEqual([]);
    const event = join(root, "event.json");
    for (const before of [prior, upstream, "f".repeat(40)]) {
      writeFileSync(event, JSON.stringify({ before, after: head }));
      expect(cli(root, ["--event", event]).status).toBe(0);
    }
    const pullEvent = (baseSha: string, headSha = head) =>
      JSON.stringify({
        pull_request: {
          base: { sha: baseSha },
          head: { sha: headSha },
          title: "Safe title",
          body: "Safe body",
        },
      });
    // A queued PR event can still name the base from before main was merged.
    for (const baseSha of [base, upstream]) {
      writeFileSync(event, pullEvent(baseSha));
      const result = cli(root, ["--event", event]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe("");
    }
    const introduced = commit(`${login}\n`, "branch-secret.md");
    const removed = commit(
      "Removed before the final tree\n",
      "branch-secret.md",
    );
    writeFileSync(event, pullEvent(base, removed));
    const result = cli(root, ["--event", event]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      `commit ${introduced} "branch-secret.md":1: privacy/login-token`,
    );
    expect(result.stderr).not.toContain(`commit ${upstream}`);
    expect(result.stderr).not.toContain(secret);
    // Without the published main ref the original, strict event range remains.
    git("update-ref", "-d", "refs/remotes/origin/main");
    writeFileSync(event, pullEvent(base));
    expect(cli(root, ["--event", event]).stderr).toContain(
      `commit ${upstream} "commit message":3: privacy/email`,
    );
    git("update-ref", "refs/remotes/origin/main", upstream);
    writeFileSync(
      event,
      JSON.stringify({ before: prior, after: git("rev-parse", "HEAD") }),
    );
    expect(cli(root, ["--event", event]).stderr).toContain(
      "privacy/login-token",
    );
    const refs = join(root, "refs");
    writeFileSync(refs, `refs/heads/topic ${head} refs/heads/topic ${prior}\n`);
    expect(cli(root, ["--pre-push", refs]).status).toBe(0);
  }));

test("binary additions and updates do not produce text findings", () =>
  repository(({ root, git, base, commit }) => {
    const saveBinary = () => {
      writeFileSync(
        join(root, "golden.png"),
        Buffer.from(`\x89PNG\0${email}\n${login}\n`),
      );
      git("add", "golden.png");
      git("-c", "core.hooksPath=/dev/null", "commit", "-qm", "binary fixture");
    };
    saveBinary();
    const binaryBase = git("rev-parse", "HEAD");
    expect(scanPrivacyRange(root, base, binaryBase)).toEqual([]);
    writeFileSync(join(root, "golden.png"), Buffer.from("\x89PNG\0safe\n"));
    git("add", "golden.png");
    git("-c", "core.hooksPath=/dev/null", "commit", "-qm", "binary update");
    saveBinary();
    expect(scanPrivacyRange(root, binaryBase, "HEAD")).toEqual([]);
    const head = commit(`${email}\n`, "text.png");
    expect(scanPrivacyRange(root, binaryBase, head)).toContainEqual(
      expect.objectContaining({ file: "text.png", rule: "email" }),
    );
  }));

test("published dependency attribution is reusable only in the root generated licence artifact", () =>
  repository(({ root, git, commit }) => {
    const baseline = commit(
      `- \`package@1.0.0\` — Author <${email}>\n`,
      "DEPENDENCY_LICENSES.md",
    );
    git("update-ref", "refs/remotes/origin/main", baseline);
    const updated = commit(
      `- \`package@2.0.0\` — Author <${email}>\n`,
      "DEPENDENCY_LICENSES.md",
    );
    expect(scanPrivacyRange(root, baseline, updated)).toEqual([]);
    const outside = commit(`${email}\n`, "report.md");
    expect(scanPrivacyRange(root, updated, outside)).toContainEqual(
      expect.objectContaining({ file: "report.md", rule: "email" }),
    );
    const unknown = ["new-person", "mail-provider.com"].join("@");
    const bad = commit(
      `Author <${email}>\nAuthor <${unknown}>\n${login}\n${home}\n`,
      "DEPENDENCY_LICENSES.md",
    );
    const findings = scanPrivacyRange(root, outside, bad);
    for (const rule of ["email", "login-token", "home-path"])
      expect(findings).toContainEqual(
        expect.objectContaining({ file: "DEPENDENCY_LICENSES.md", rule }),
      );
    const actual = readFileSync(
      join(import.meta.dir, "../DEPENDENCY_LICENSES.md"),
      "utf8",
    );
    const trusted = commit(actual, "DEPENDENCY_LICENSES.md");
    git("update-ref", "refs/remotes/origin/main", trusted);
    const refreshed = commit(
      actual
        .split("\n")
        .map((line) => (line ? ` ${line}` : line))
        .join("\n"),
      "DEPENDENCY_LICENSES.md",
    );
    expect(scanPrivacyRange(root, trusted, refreshed)).toEqual([]);
  }));

test("reviewed Knip copyright address is allowed only in the root generated licence artifact", () =>
  repository(({ base, commit, root }) => {
    const address = ["hiroki.osame", "gmail.com"].join("@");
    const copyright = `Copyright (c) Hiroki Osame <${address}>\n`;
    const licensed = commit(copyright, "DEPENDENCY_LICENSES.md");
    expect(scanPrivacyRange(root, base, licensed)).toEqual([]);
    expect(privacyRules(copyright)).toContain("email");
    mkdirSync(join(root, "nested"));
    mkdirSync(join(root, "scripts"));
    let previous = licensed;
    for (const file of [
      "report.md",
      "DEPENDENCY_NOTICES.md",
      "nested/DEPENDENCY_LICENSES.md",
      "scripts/privacy-allowlist.ts",
    ]) {
      const outside = commit(copyright, file);
      expect(scanPrivacyRange(root, previous, outside)).toContainEqual(
        expect.objectContaining({ file, rule: "email" }),
      );
      previous = outside;
    }
    const otherAddresses = [
      ["hiroki.osame", "mail-provider.com"].join("@"),
      ["another-person", "gmail.com"].join("@"),
      ["hiroki.osame", "gmail.com.evil.org"].join("@"),
    ];
    const bad = commit(
      copyright + otherAddresses.join("\n") + `\n${login}\n${home}\n`,
      "DEPENDENCY_LICENSES.md",
    );
    const findings = scanPrivacyRange(root, previous, bad);
    expect(findings.filter((finding) => finding.rule === "email")).toHaveLength(
      3,
    );
    for (const rule of ["login-token", "home-path"])
      expect(findings).toContainEqual(
        expect.objectContaining({ file: "DEPENDENCY_LICENSES.md", rule }),
      );
  }));

const roamgateCopyrightEmails = [
  ["eliverlara", "gmail.com"].join("@"),
  ["development", "svengreb.de"].join("@"),
];
for (const [index, address] of roamgateCopyrightEmails.entries()) {
  test(`reviewed Roamgate package attribution ${index} retains value and file boundaries`, () =>
    repository(({ root, git, base, commit }) => {
      const copyright = `Copyright (c) Example package author <${address}>\n`;
      const licensed = commit(copyright, "DEPENDENCY_LICENSES.md");
      expect(scanPrivacyRange(root, base, licensed)).toEqual([]);
      expect(scanPrivacyText(copyright, "PR body").map((f) => f.rule)).toEqual([
        "email",
      ]);
      mkdirSync(join(root, "nested"));
      let previous = licensed;
      for (const file of [
        "report.md",
        "DEPENDENCY_NOTICES.md",
        "nested/DEPENDENCY_LICENSES.md",
      ]) {
        const outside = commit(copyright, file);
        expect(scanPrivacyRange(root, previous, outside)).toContainEqual(
          expect.objectContaining({ file, rule: "email" }),
        );
        previous = outside;
      }
      const mixed = commit(
        copyright.trimEnd() + ` ${email}\n${home}\n${login}\n`,
        "DEPENDENCY_LICENSES.md",
      );
      expect(
        scanPrivacyRange(root, previous, mixed).map((f) => f.rule),
      ).toEqual(["email", "home-path", "login-token"]);
      git("commit", "--allow-empty", "-qm", copyright);
      const world = git("rev-parse", "HEAD");
      expect(scanPrivacyRange(root, mixed, world)).toContainEqual(
        expect.objectContaining({
          file: "commit message",
          rule: "email",
          commit: world,
        }),
      );
    }));
}

test("main pushes cannot approve newly added attribution addresses", () =>
  repository(({ root, git, commit }) => {
    const before = commit(`Author <${email}>\n`, "DEPENDENCY_LICENSES.md");
    const unknown = ["new-person", "mail-provider.com"].join("@");
    const after = commit(
      `Author <${email}>\nNew author <${unknown}>\n`,
      "DEPENDENCY_LICENSES.md",
    );
    git("update-ref", "refs/remotes/origin/main", after);
    const event = join(root, "event.json");
    writeFileSync(event, JSON.stringify({ before, after }));
    const result = cli(root, ["--event", event]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      '"DEPENDENCY_LICENSES.md":2: privacy/email',
    );
    expect(result.stderr).not.toContain(unknown);
  }));

test("pre-push scans every actual ref and ignores branch deletions", () =>
  repository(({ root, git, base, commit }) => {
    const bad = commit(`${login}\n`);
    git("checkout", "-q", "--detach", base);
    const clean = commit("Safe\n");
    const refs = join(root, "refs");
    const row = (head: string, prior: string) =>
      `refs/heads/example ${head} refs/heads/example ${prior}\n`;
    writeFileSync(refs, row(clean, base) + row(bad, "0".repeat(40)));
    expect(cli(root, ["--pre-push", refs]).status).toBe(1);
    writeFileSync(refs, row("0".repeat(40), bad));
    expect(cli(root, ["--pre-push", refs]).status).toBe(0);
    writeFileSync(refs, row(clean, "f".repeat(40)));
    expect(cli(root, ["--pre-push", refs]).status).toBe(0);
    writeFileSync(refs, row(bad, "f".repeat(40)));
    expect(cli(root, ["--pre-push", refs]).stderr).toContain(
      "privacy/login-token",
    );
    writeFileSync(refs, "invalid input");
    expect(cli(root, ["--pre-push", refs]).status).toBe(1);
  }));

test("renames, unusual filenames, root commits and session-secret files have no bypass", () =>
  repository(({ root, git, base, commit }) => {
    const path = 'report with spaces\nand "quotes".md';
    const bad = commit(`${login}\n`, path);
    expect(scanPrivacyRange(root, base, bad)).toContainEqual(
      expect.objectContaining({ file: path, line: 1 }),
    );
    git("checkout", "-q", "--detach", base);
    git("mv", "report.md", "renamed.md");
    git("-c", "core.hooksPath=/dev/null", "commit", "-qm", "rename");
    expect(scanPrivacyRange(root, base, "HEAD")).toContainEqual(
      expect.objectContaining({ file: "renamed.md", rule: "home-path" }),
    );
    expect(scanPrivacyRange(root, null, base)).not.toEqual([]);
    mkdirSync(join(root, "nested"));
    commit(
      `{"version":1,"secret":"${secret}"}\n`,
      "nested/session-secret.json",
    );
    expect(scanPrivacyRange(root, base, "HEAD")).toContainEqual(
      expect.objectContaining({ rule: "session-secret" }),
    );
  }));

test("diagnostics redact private filenames and never echo any matched content", () =>
  repository(({ root, base, commit }) => {
    const path = tailnet + ".md";
    const head = commit(`${login} ${email} ${home}\n`, path);
    const result = cli(root, ["--range", base, head]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("[redacted-path]");
    for (const value of [secret, email, home, tailnet]) {
      expect(result.stderr).not.toContain(value);
      expect(result.stdout).not.toContain(value);
    }
  }));

test("merged side-branch history and merge resolutions are scanned", () =>
  repository(({ root, git, base, commit }) => {
    git("checkout", "-q", "-b", "side");
    commit(`${login}\n`, "side.md");
    commit("Removed in side branch\n", "side.md");
    git("checkout", "-q", "main");
    commit("Main change\n", "main.md");
    git(
      "-c",
      "core.hooksPath=/dev/null",
      "merge",
      "-q",
      "--no-ff",
      "--no-edit",
      "side",
    );
    expect(scanPrivacyRange(root, base, "HEAD")).toContainEqual(
      expect.objectContaining({ file: "side.md", rule: "login-token" }),
    );
    writeFileSync(join(root, "resolution.md"), `${email}\n`);
    git("add", "resolution.md");
    git(
      "-c",
      "core.hooksPath=/dev/null",
      "commit",
      "-q",
      "--amend",
      "--no-edit",
    );
    expect(scanPrivacyRange(root, base, "HEAD")).toContainEqual(
      expect.objectContaining({ file: "resolution.md", rule: "email" }),
    );
  }));

test("missing main scans all history and default CLI checks the unpublished branch", () =>
  repository(({ root, git, commit }) => {
    commit(`${login}\n`);
    expect(cli(root, []).status).toBe(1);
    git("update-ref", "-d", "refs/remotes/origin/main");
    const result = cli(root, []);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("privacy/home-path");
    expect(result.stderr).not.toContain(home);
  }));

test("owner-approved immutable upstream synthetic path passes its history scan", () => {
  const commit = "0cd2dcd88d00ed295373d9de1167eeab552b4826";
  const findings = scanPrivacyRange(
    join(import.meta.dir, ".."),
    `${commit}^`,
    commit,
  );
  expect(findings.filter(({ rule }) => rule === "home-path")).toEqual([]);
  // Main also scans metadata; this approval must not suppress its findings.
  expect(findings).toContainEqual(
    expect.objectContaining({ file: "commit message", rule: "email", commit }),
  );
});

test("historical approval requires the exact commit, blob, path, line and rule", () => {
  const approved = [
    "0cd2dcd88d00ed295373d9de1167eeab552b4826",
    "d064839cec2b06b3a1675445d42ca9db9935d880",
    "web/src/agentPrompt.test.ts",
    244,
    "home-path",
  ] as const;
  expect(reviewedHistoricalPrivacyFinding(...approved)).toBe(true);
  for (const [index, value] of [
    [0, "0".repeat(40)],
    [1, "0".repeat(40)],
    [2, "web/src/agentPrompt.test.ts.copy"],
    [2, "commit message"],
    [3, 243],
    [3, 245],
    ...[
      "email",
      "private-ip",
      "tailnet-ipv6",
      "tailnet-host",
      "login-token",
      "world-password",
      "session-secret",
      "claude-session-link",
      "claude-session-trailer",
      "claude-code-footer",
      "claude-coauthor",
    ].map((rule) => [4, rule]),
  ] as [number, string | number][]) {
    const other: [string, string, string, number, string] = [...approved];
    (other as (string | number)[])[index] = value;
    expect(reviewedHistoricalPrivacyFinding(...other)).toBe(false);
  }
  expect(
    privacyRules(["", "Users", "me", "repo", "second.txt"].join("/")),
  ).toContain("home-path");
});

test("a copy of the approved synthetic path in a new commit still fails", () =>
  repository(({ root, base, commit }) => {
    const file = "web/src/agentPrompt.test.ts";
    mkdirSync(join(root, "web/src"), { recursive: true });
    const text = ["", "Users", "me", "repo", "second.txt"].join("/");
    const head = commit("\n".repeat(243) + text + "\n", file);
    expect(scanPrivacyRange(root, base, head)).toContainEqual({
      file,
      line: 244,
      rule: "home-path",
      commit: head,
    });
  }));
