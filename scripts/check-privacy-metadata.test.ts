import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkPrBody, checkPrBodyEvent } from "./check-pr-body";
import {
  metadataCases,
  repository,
  script,
  cli,
} from "./check-privacy.fixture";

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
