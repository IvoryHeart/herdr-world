import { reviewedAttributionEmails } from "./privacy-allowlist";
import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { scanPrivacyRange, scanPrivacyText } from "./check-privacy";
import { checkPrBody, checkPrBodyEvent } from "./check-pr-body";
import {
  email,
  noreply,
  metadataCases,
  type RepositoryFixture,
  repository,
  cli,
} from "./check-privacy.fixture";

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
