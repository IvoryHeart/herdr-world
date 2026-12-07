import { expect, test } from "bun:test";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

type Step = {
  id?: string;
  name?: string;
  uses?: string;
  if?: string;
  run?: string;
  env?: Record<string, string>;
};
type Job = {
  name?: string;
  needs?: string | string[];
  if?: string;
  permissions?: unknown;
  uses?: string;
  with?: Record<string, string>;
  secrets?: Record<string, string>;
  outputs?: Record<string, string>;
  "runs-on"?: string;
  "timeout-minutes"?: number;
  steps?: Step[];
};
type Workflow = {
  on: unknown;
  permissions: unknown;
  jobs: Record<string, Job>;
};

const load = (name: string) =>
  Bun.YAML.parse(readFileSync(`.github/workflows/${name}`, "utf8")) as Workflow;
const discord = load("discord-release.yml");
const release = load("release.yml");
const sent = discord.jobs.sent!;
const announce = discord.jobs.announce!;
const step = (job: Job, name: string) =>
  job.steps!.find((s) => s.name === name)!;
const check = step(announce, "Check the webhook is configured");
const send = step(announce, "Post to the announcements channel");
const lookup = step(sent, "Look for a successful post in an earlier attempt");

// A small evaluator for the GitHub expressions these jobs use, so admissions
// are checked by evaluating the workflow's own text.
type Value = string | number | boolean | null | Record<string, unknown>;
function evaluate(
  source: string,
  context: Record<string, unknown>,
  status: { cancelled?: boolean; success?: boolean } = {},
): Value {
  const text = source.trim().replace(/^\$\{\{([\s\S]*)\}\}$/, "$1");
  const tokens = text.match(
    /'(?:[^']|'')*'|&&|\|\||==|!=|[()!,]|[A-Za-z_][\w.-]*|\d+/g,
  )!;
  let at = 0;
  const peek = () => tokens[at];
  const take = (want?: string) => {
    const token = tokens[at++]!;
    if (want && token !== want) throw new Error(`expected ${want} in ${text}`);
    return token;
  };
  const truthy = (value: Value) =>
    !(value === false || value === null || value === 0 || value === "");
  const same = (a: Value, b: Value) =>
    typeof a === "string" && typeof b === "string"
      ? a.toLowerCase() === b.toLowerCase()
      : String(a) === String(b);
  const functions: Record<string, (...args: Value[]) => Value> = {
    cancelled: () => !!status.cancelled,
    success: () => status.success ?? true,
    always: () => true,
    startsWith: (a, b) =>
      String(a ?? "")
        .toLowerCase()
        .startsWith(String(b ?? "").toLowerCase()),
    contains: (a, b) =>
      String(a ?? "")
        .toLowerCase()
        .includes(String(b ?? "").toLowerCase()),
  };
  const primary = (): Value => {
    const token = take();
    if (token === "(") {
      const value = or();
      take(")");
      return value;
    }
    if (token.startsWith("'")) return token.slice(1, -1).replaceAll("''", "'");
    if (/^\d+$/.test(token)) return Number(token);
    if (token === "true" || token === "false") return token === "true";
    if (token === "null") return null;
    if (peek() === "(") {
      take("(");
      const args: Value[] = [];
      while (peek() !== ")") {
        args.push(or());
        if (peek() === ",") take(",");
      }
      take(")");
      return functions[token]!(...args);
    }
    let value: unknown = context;
    for (const part of token.split("."))
      value =
        value && typeof value === "object"
          ? (value as Record<string, unknown>)[part]
          : undefined;
    return (value ?? null) as Value;
  };
  const unary = (): Value => {
    if (peek() === "!") {
      take("!");
      return !truthy(unary());
    }
    const left = primary();
    if (peek() === "==" || peek() === "!=") {
      const equal = same(left, take() === "==" ? primary() : primary());
      return tokens[at - 2] === "==" ? equal : !equal;
    }
    return left;
  };
  const and = (): Value => {
    let value = unary();
    while (peek() === "&&") {
      take();
      const right = unary();
      value = truthy(value) ? right : value;
    }
    return value;
  };
  const or = (): Value => {
    let value = and();
    while (peek() === "||") {
      take();
      const right = and();
      value = truthy(value) ? value : right;
    }
    return value;
  };
  const value = or();
  if (at !== tokens.length) throw new Error(`unparsed ${text}`);
  return value;
}
const admits = (
  condition: string | undefined,
  context: Record<string, unknown>,
  status: { cancelled?: boolean; success?: boolean } = {},
) => {
  const value = evaluate(condition ?? "success()", context, status);
  return !(value === false || value === null || value === 0 || value === "");
};

test("the evaluator follows GitHub's operators", () => {
  const context = { github: { ref: "refs/tags/v1" }, needs: {} };
  expect(
    evaluate(
      "${{ 'A' == 'a' && startsWith(github.ref, 'refs/tags/') }}",
      context,
    ),
  ).toBe(true);
  expect(evaluate("!cancelled() && needs.x.result == 'success'", context)).toBe(
    false,
  );
  expect(evaluate("needs.x.outputs.y || 'fallback'", context)).toBe("fallback");
});

const canonical = "IvoryHeart/herdr-world";
const tagPush = {
  repository: canonical,
  event_name: "push",
  ref: "refs/tags/v1.2.3",
};

test("Release posts once GitHub has the release, also when retained bytes skip the candidate build", () => {
  // Releases published with the workflow token start no release event.
  const publish = release.jobs.publish!;
  const created = publish.steps!.find((s) =>
    s.uses?.startsWith("softprops/action-gh-release@"),
  )!;
  expect(created.id).toBe("release");
  expect(publish.outputs?.url).toBe("${{ steps.release.outputs.url }}");
  const job = release.jobs.discord!;
  expect(job.needs).toBe("publish");
  expect(job.permissions).toEqual({ actions: "read" });
  expect(job.uses).toBe("./.github/workflows/discord-release.yml");
  expect(job.with).toEqual({
    tag: "${{ github.ref_name }}",
    url: "${{ needs.publish.outputs.url }}",
    prerelease: "${{ contains(github.ref_name, '-rc.') }}",
  });
  expect(job.secrets).toEqual({
    DISCORD_RELEASES_WEBHOOK: "${{ secrets.DISCORD_RELEASES_WEBHOOK }}",
  });

  // Walk validate → candidate → publish → discord with the real conditions.
  const graph = (
    retained: boolean,
    publishResult: string,
    cancelled = false,
  ) => {
    const needs: Record<string, { result: string; outputs: object }> = {
      validate: {
        result: "success",
        outputs: { retained: String(retained), version: "1.2.3" },
      },
    };
    const run = (name: string, result: string) => {
      const job = release.jobs[name]!;
      const ancestors = [job.needs ?? []].flat();
      // Implicit success() also fails on a skipped ancestor (actions/runner#2205).
      const success = ancestors.every((n) => needs[n]?.result === "success");
      needs[name] = {
        result: admits(
          job.if,
          { github: tagPush, needs },
          { cancelled, success },
        )
          ? result
          : "skipped",
        outputs: {},
      };
    };
    run("candidate", "success");
    run("publish", publishResult);
    run("discord", "success");
    return {
      candidate: needs.candidate!.result,
      discord: needs.discord!.result,
    };
  };
  expect(graph(true, "success")).toEqual({
    candidate: "skipped",
    discord: "success",
  });
  expect(graph(false, "success")).toEqual({
    candidate: "success",
    discord: "success",
  });
  expect(graph(true, "failure").discord).toBe("skipped");
  expect(graph(true, "success", true).discord).toBe("skipped");
  // Negative control: the implicit default would skip the retained recovery.
  expect(
    admits(undefined, {}, { success: false /* candidate was skipped */ }),
  ).toBe(false);
  // A fork's Release never calls it.
  expect(
    admits(job.if, {
      github: { ...tagPush, repository: "someone/herdr-world" },
      needs: { publish: { result: "success" } },
    }),
  ).toBe(false);
  // An announcement problem never blocks the channels' release result.
  for (const [name, other] of Object.entries(release.jobs))
    if (name !== "discord")
      expect([other.needs ?? []].flat()).not.toContain("discord");
});

test("only this repository's release or Release tag push can post; forks and other events cannot", () => {
  expect(discord.on).toEqual({
    release: { types: ["published"] },
    workflow_call: {
      inputs: {
        tag: { type: "string", required: true },
        url: { type: "string", required: true },
        prerelease: { type: "boolean", required: true },
      },
      secrets: { DISCORD_RELEASES_WEBHOOK: { required: false } },
    },
  });
  const allowed = (github: object) => admits(sent.if, { github });
  expect(allowed({ repository: canonical, event_name: "release" })).toBe(true);
  expect(allowed(tagPush)).toBe(true);
  for (const github of [
    { repository: "someone/herdr-world", event_name: "release" },
    { ...tagPush, repository: "someone/herdr-world" },
    {
      repository: canonical,
      event_name: "pull_request",
      ref: "refs/pull/1/merge",
    },
    {
      repository: canonical,
      event_name: "pull_request_target",
      ref: "refs/heads/main",
    },
    { repository: canonical, event_name: "push", ref: "refs/heads/main" },
    {
      repository: canonical,
      event_name: "workflow_dispatch",
      ref: "refs/tags/v1.2.3",
    },
    { repository: canonical, event_name: "schedule", ref: "refs/heads/main" },
  ])
    expect(allowed(github)).toBe(false);
  // The send waits on the guard: a skipped guard leaves no 'false' output.
  expect(announce.needs).toBe("sent");
  expect(
    admits(announce.if, { needs: { sent: { outputs: { sent: "false" } } } }),
  ).toBe(true);
  for (const output of ["true", ""])
    expect(
      admits(announce.if, { needs: { sent: { outputs: { sent: output } } } }),
    ).toBe(false);
});

test("the sender has no permissions or checkout and reads only the tag, URL and prerelease flag", () => {
  expect(discord.permissions).toEqual({});
  expect(Object.keys(discord.jobs)).toEqual(["sent", "announce"]);
  expect(sent.permissions).toEqual({ actions: "read" });
  expect(announce.permissions).toEqual({});
  for (const job of [sent, announce]) {
    expect(job["runs-on"]).toBe("ubuntu-latest");
    expect(job["timeout-minutes"]).toBeLessThanOrEqual(5);
    for (const s of job.steps!) {
      expect(s.uses).toBeUndefined();
      expect(s.run).not.toContain("${{");
    }
  }
  expect(check.env).toEqual({
    WEBHOOK: "${{ secrets.DISCORD_RELEASES_WEBHOOK }}",
  });
  // Never the release body.
  expect(send.env).toEqual({
    WEBHOOK: "${{ secrets.DISCORD_RELEASES_WEBHOOK }}",
    TAG: "${{ github.event_name == 'release' && github.event.release.tag_name || inputs.tag }}",
    URL: "${{ github.event_name == 'release' && github.event.release.html_url || inputs.url }}",
    PRERELEASE:
      "${{ github.event_name == 'release' && github.event.release.prerelease || inputs.prerelease }}",
  });
  const tag = "v1.2.3";
  const url = "https://github.example/releases/tag/v1.2.3";
  const values = (event_name: string) =>
    Object.fromEntries(
      ["TAG", "URL", "PRERELEASE"].map((name) => [
        name,
        evaluate(send.env![name]!, {
          github: {
            event_name,
            event: {
              release: { tag_name: tag, html_url: url, prerelease: true },
            },
          },
          inputs: { tag, url, prerelease: true },
        }),
      ]),
    );
  expect(values("release")).toEqual({ TAG: tag, URL: url, PRERELEASE: true });
  expect(values("push")).toEqual({ TAG: tag, URL: url, PRERELEASE: true });
});

/** Runs one step's script in a scratch folder with fake gh/curl on PATH. */
function runStep(
  script: string,
  env: Record<string, string>,
  fakes: Record<string, string> = {},
) {
  const directory = mkdtempSync(join(tmpdir(), "discord-release-"));
  try {
    const bin = join(directory, "bin");
    mkdirSync(bin);
    const fake = {
      curl: `printf '%s\\n' "$@" > "${directory}/curl-args"\ncat > "${directory}/curl-body"\n`,
      gh: `printf '%s\\n' "$@" > "${directory}/gh-args"\n`,
      ...fakes,
    };
    for (const [name, body] of Object.entries(fake)) {
      writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}`);
      chmodSync(join(bin, name), 0o755);
    }
    const output = join(directory, "output");
    writeFileSync(output, "");
    const result = Bun.spawnSync(["bash", "-e", "-c", script], {
      cwd: directory,
      env: {
        PATH: `${bin}:${process.env.PATH}`,
        GITHUB_OUTPUT: output,
        ...env,
      },
    });
    const read = (name: string) => {
      try {
        return readFileSync(join(directory, name), "utf8");
      } catch {
        return null;
      }
    };
    return {
      exitCode: result.exitCode,
      log: `${result.stdout}${result.stderr}`,
      output: read("output")!,
      curlArgs: read("curl-args"),
      curlBody: read("curl-body"),
      ghArgs: read("gh-args"),
    };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const event = {
  WEBHOOK: "https://discord.example/api/webhooks/1/secret",
  URL: "https://github.example/world/releases/tag/v1.2.3",
};

test("a release posts its tag and URL without mentions or printing the webhook", () => {
  const sent = runStep(send.run!, {
    ...event,
    TAG: "v1.2.3",
    PRERELEASE: "false",
  });
  expect(sent.exitCode).toBe(0);
  expect(JSON.parse(sent.curlBody!)).toEqual({
    content: `Herdr World v1.2.3 is out: ${event.URL}`,
    allowed_mentions: { parse: [] },
  });
  expect(sent.curlArgs!.split("\n")).toContain(event.WEBHOOK);
  expect(sent.log).not.toContain(event.WEBHOOK);
});

test("a prerelease says so, and a hostile tag stays inert JSON text", () => {
  const tag = 'v1.2.3-rc.1" @everyone $(touch pwned)';
  const sent = runStep(send.run!, { ...event, TAG: tag, PRERELEASE: "true" });
  expect(sent.exitCode).toBe(0);
  expect(JSON.parse(sent.curlBody!)).toEqual({
    content: `Herdr World ${tag} (prerelease) is out: ${event.URL}`,
    allowed_mentions: { parse: [] },
  });
});

test("without the webhook secret the post step is skipped, not run, and nothing is printed", () => {
  const missing = runStep(check.run!, { WEBHOOK: "" });
  expect(missing.exitCode).toBe(0);
  expect(missing.output).toBe("configured=false\n");
  expect(missing.log).toContain("skipping");
  expect(missing.curlArgs).toBeNull();
  expect(
    admits(send.if, {
      steps: { webhook: { outputs: { configured: "false" } } },
    }),
  ).toBe(false);
  const present = runStep(check.run!, { WEBHOOK: event.WEBHOOK });
  expect(present.output).toBe("configured=true\n");
  expect(present.log).not.toContain(event.WEBHOOK);
  expect(check.id).toBe("webhook");
  expect(
    admits(send.if, {
      steps: { webhook: { outputs: { configured: "true" } } },
    }),
  ).toBe(true);
});

const jobs = (
  attempt: number,
  steps: { name: string; conclusion: string }[],
) => ({ run_attempt: attempt, steps });
const posted = {
  name: "Post to the announcements channel",
  conclusion: "success",
};
const pages = (...pageJobs: ReturnType<typeof jobs>[][]) =>
  `cat <<'JSON'\n${pageJobs.map((j) => JSON.stringify({ jobs: j })).join("\n")}\nJSON\n`;
const guard = (attempt: number, gh?: string) =>
  runStep(
    lookup.run!,
    {
      GH_REPO: "example/world",
      RUN: "7",
      ATTEMPT: String(attempt),
      GH_TOKEN: "t",
    },
    gh ? { gh } : {},
  );

test("a first attempt posts without asking GitHub", () => {
  const first = guard(1);
  expect(first.exitCode).toBe(0);
  expect(first.output).toBe("sent=false\n");
  expect(first.ghArgs).toBeNull();
});

test("a rerun skips after an earlier successful post, across pages", () => {
  const again = guard(
    3,
    pages(
      [jobs(1, [{ name: "Set up job", conclusion: "success" }])],
      [jobs(2, [posted]), jobs(3, [])],
    ),
  );
  expect(again.exitCode).toBe(0);
  expect(again.output).toBe("sent=true\n");
  expect(again.log).toContain("already posted");
});

test("a rerun still posts when no earlier attempt sent: failed, skipped, unconfigured or not started", () => {
  for (const earlier of [
    [jobs(1, [{ ...posted, conclusion: "failure" }])],
    [jobs(1, [{ ...posted, conclusion: "skipped" }])],
    [
      jobs(1, [
        { name: "Check the webhook is configured", conclusion: "success" },
      ]),
    ],
    [jobs(1, [])],
    // This attempt's own job does not count as an earlier post.
    [jobs(2, [posted])],
  ]) {
    const retry = guard(2, pages(earlier));
    expect(retry.exitCode).toBe(0);
    expect(retry.output).toBe("sent=false\n");
  }
});

test("the earlier-post lookup reads every attempt's jobs for this run only", () => {
  const recorded = guard(
    2,
    // The step runs in the scratch folder, where runStep reads gh-args.
    `printf '%s\\n' "$@" > gh-args\n${pages([])}`,
  );
  expect(recorded.ghArgs!.trim().split("\n")).toEqual([
    "api",
    "--paginate",
    "repos/example/world/actions/runs/7/jobs?filter=all&per_page=100",
  ]);
});

test("a failed lookup fails the guard instead of posting twice", () => {
  const broken = guard(2, "echo 'HTTP 403' >&2\nexit 1\n");
  expect(broken.exitCode).not.toBe(0);
  expect(broken.output).toBe("");
});
