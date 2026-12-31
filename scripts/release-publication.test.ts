import { expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const jobs = (
  Bun.YAML.parse(readFileSync(".github/workflows/release.yml", "utf8")) as any
).jobs;
const command = (job: string, name: string) =>
  jobs[job].steps.find((step: any) => step.name === name).run;

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "release-actions-"));
  for (const dir of [
    "bin",
    "candidate/npm",
    "candidate/github",
    "remote",
    "package",
  ])
    mkdirSync(join(root, dir), { recursive: true });
  const env = {
    ...process.env,
    PATH: `${root}/bin:${process.env.PATH}`,
    FIXTURE: root,
    RELEASE_VERSION: "0.3.8-rc.1",
    TAG: "v0.3.8-rc.1",
    GH_REPO: "example/project",
  };
  const run = (script: string, extra: Record<string, string> = {}) =>
    Bun.spawnSync(["bash", "-euc", script], {
      cwd: root,
      env: { ...env, ...extra },
      stdout: "pipe",
      stderr: "pipe",
    });
  writeFileSync(
    join(root, "bin/gh"),
    `#!/usr/bin/env node
const fs = require('node:fs'), path = require('node:path');
const args = process.argv.slice(2), root = process.env.FIXTURE;
if(args[0] === 'api') {
  if(process.env.API_FAIL) process.exit(1);
  const url = args.find(arg => arg.startsWith('repos/')) || '';
  if(url.includes('/check-runs')) {
    const counter = path.join(root,'check-polls');
    const polls = fs.existsSync(counter)? Number(fs.readFileSync(counter,'utf8')):0;
    fs.writeFileSync(counter,String(polls+1));
    const sequence = JSON.parse(process.env.CHECK_RUNS || '[[]]');
    console.log(JSON.stringify({check_runs: sequence[Math.min(polls, sequence.length-1)]}));
  } else if(url.includes('/commits/')) console.log(process.env.RELEASE_PRS || '[]');
  else if(url.includes('/pulls?')) console.log(process.env.TAP_PULLS || '[]');
  else if(url.includes('/contents/')) {
    const [file, query] = url.split('/contents/')[1].split('?');
    const ref = query ? new URLSearchParams(query).get('ref') : 'main';
    const stored = path.join(root,'tap-refs',ref,file);
    if(fs.existsSync(stored)) console.log(fs.readFileSync(stored).toString('base64'));
    else if(ref === 'main') console.log(Buffer.from('previous Formula').toString('base64'));
    else process.exit(1);
  }
  else console.log('v0.3.8-rc.1');
} else if(args[0] === 'pr' && args[1] === 'merge') {
  if(process.env.MERGE_FAIL) process.exit(1);
  fs.appendFileSync(path.join(root,'merges'),JSON.stringify(args)+'\\n');
} else if(args[0] === 'label' && args[1] === 'create') {
  fs.appendFileSync(path.join(root,'labels'),JSON.stringify(args)+'\\n');
} else if(args[0] === 'pr' && args[1] === 'edit') {
  if(process.env.EDIT_FAIL) process.exit(1);
  fs.appendFileSync(path.join(root,'edits'),JSON.stringify(args)+'\\n');
} else if(args[0] === 'pr' && args[1] === 'list') {
  const result = require('node:child_process').spawnSync('jq', ['-r', args[args.indexOf('--jq')+1]], {input:process.env.TAP_PRS || '[]',encoding:'utf8'});
  process.stdout.write(result.stdout); process.exit(result.status ?? 1);
} else if(args[1] === 'view') console.log(fs.readdirSync(path.join(root,'remote')).join('\\n'));
else if(args[1] === 'download') {
  const target = args[args.indexOf('--dir')+1];
  for(const name of fs.readdirSync(path.join(root,'remote'))) fs.copyFileSync(path.join(root,'remote',name),path.join(target,name));
} else process.exit(64);
`,
    { mode: 0o755 },
  );
  // A test clock: `sleep` advances it instead of waiting, `date +%s` reads it.
  writeFileSync(
    join(root, "bin/date"),
    `#!/usr/bin/env bash
[ "$1" = +%s ] || exit 64
cat "$FIXTURE/clock" 2>/dev/null || echo 1000
`,
    { mode: 0o755 },
  );
  writeFileSync(
    join(root, "bin/sleep"),
    `#!/usr/bin/env bash
now=$(cat "$FIXTURE/clock" 2>/dev/null || echo 1000)
echo $(( now + $1 )) > "$FIXTURE/clock"
`,
    { mode: 0o755 },
  );
  writeFileSync(
    join(root, "bin/npm"),
    `#!/usr/bin/env node
const fs = require('node:fs'), crypto = require('node:crypto'), cp = require('node:child_process'), path = require('node:path');
const args = process.argv.slice(2), root = process.env.FIXTURE, file = path.join(root,'registry.json');
const registry = fs.existsSync(file)? JSON.parse(fs.readFileSync(file)):{};
if(args[0] === 'view') {
  if(process.env.API_FAIL) {console.error('E503');process.exit(1);}
  if(!(args[1] in registry)) {console.error('E404');process.exit(1);}
  console.log(JSON.stringify(registry[args[1]]));
} else if(args[0] === 'publish') {
  if(!args.includes('--provenance') || !args.includes('next')) process.exit(64);
  const manifest = JSON.parse(cp.execFileSync('tar',['-xOf',args[1],'package/package.json']));
  const key = manifest.name+'@'+manifest.version;
  if(process.env.FAIL_PACKAGE && key.includes(process.env.FAIL_PACKAGE)) process.exit(1);
  if(key in registry) {console.error('duplicate publication');process.exit(1);}
  registry[key] = 'sha512-'+crypto.createHash('sha512').update(fs.readFileSync(args[1])).digest('base64');
  fs.writeFileSync(file,JSON.stringify(registry));
  fs.appendFileSync(path.join(root,'published'),key+'\\n');
} else process.exit(64);
`,
    { mode: 0o755 },
  );
  return {
    root,
    run,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

test("existing GitHub assets must match; missing and network failures never permit drift", () => {
  const f = fixture();
  try {
    const script = command(
      "publish",
      "Refuse changes to existing published bytes",
    );
    writeFileSync(
      join(f.root, "candidate/github/archive.tar.xz"),
      "tested bytes",
    );
    writeFileSync(join(f.root, "remote/archive.tar.xz"), "tested bytes");
    expect(f.run(script).exitCode).toBe(0);
    rmSync(join(f.root, "existing"), { recursive: true });
    writeFileSync(join(f.root, "remote/archive.tar.xz"), "different bytes");
    expect(f.run(script).exitCode).toBe(1);
    rmSync(join(f.root, "existing"), { recursive: true });
    writeFileSync(join(f.root, "remote/unexpected"), "unverified bytes");
    expect(f.run(script).exitCode).toBe(1);
    expect(f.run(script, { API_FAIL: "1" }).exitCode).toBe(1);
  } finally {
    f.cleanup();
  }
});

test("published tags complete only their merged release PR, including retries and the next release", () => {
  const f = fixture();
  try {
    const script = command(
      "release-label",
      "Mark the published release PR as tagged",
    );
    const pull = (
      number: number,
      sha: string,
      label = "autorelease: pending",
    ) => ({
      number,
      merge_commit_sha: sha,
      merged_at: "2026-11-24T00:00:00Z",
      base: { ref: "main" },
      labels: [{ name: label }],
    });
    const run = (
      pulls: unknown[],
      sha = "first",
      extra: Record<string, string> = {},
    ) =>
      f.run(script, {
        RELEASE_PRS: JSON.stringify(pulls),
        TAG_COMMIT: sha,
        ...extra,
      });
    const first = pull(11, "first");
    expect(run([first, pull(12, "second")]).exitCode).toBe(0);
    const edit = JSON.parse(readFileSync(join(f.root, "edits"), "utf8").trim());
    expect(edit).toEqual([
      "pr",
      "edit",
      "11",
      "--add-label",
      "autorelease: tagged",
      "--remove-label",
      "autorelease: pending",
    ]);
    expect(run([pull(11, "first", "autorelease: tagged")]).exitCode).toBe(0);
    expect(run([pull(12, "second")], "second").exitCode).toBe(0);
    const before = readFileSync(join(f.root, "edits"), "utf8");
    for (const pulls of [
      [],
      [pull(11, "another")],
      [pull(11, "first", "unrelated")],
      [{ ...first, merged_at: null }],
      [{ ...first, base: { ref: "other" } }],
      [first, pull(13, "first")],
    ])
      expect(run(pulls).exitCode).not.toBe(0);
    expect(run([first], "first", { API_FAIL: "1" }).exitCode).not.toBe(0);
    expect(run([first], "first", { EDIT_FAIL: "1" }).exitCode).not.toBe(0);
    expect(readFileSync(join(f.root, "edits"), "utf8")).toBe(before);
  } finally {
    f.cleanup();
  }
});

test("release summary rejects skipped publication or label completion and permits retained candidates", () => {
  const f = fixture();
  try {
    const script = command(
      "publication-status",
      "One-line failure and recovery",
    );
    for (const candidate of ["success", "skipped"]) {
      const jobs = Object.fromEntries(
        [
          "validate",
          "candidate",
          "publish",
          "npm-publish",
          "homebrew-pr",
          "release-label",
        ].map((name) => [
          name,
          { result: name === "candidate" ? candidate : "success" },
        ]),
      );
      const run = () =>
        f.run(script, {
          RESULTS: JSON.stringify(jobs),
          GITHUB_STEP_SUMMARY: join(f.root, "summary"),
        });
      expect(run().exitCode).toBe(0);
      for (const name of Object.keys(jobs).filter(
        (name) => name !== "candidate",
      )) {
        for (const result of ["skipped", "failure", "cancelled"]) {
          jobs[name].result = result;
          const failed = run();
          expect(failed.exitCode).toBe(1);
          expect(failed.stdout.toString()).toContain(
            `Release stopped at ${name};`,
          );
        }
        jobs[name].result = "success";
      }
    }
  } finally {
    f.cleanup();
  }
});

test("interrupted npm publication resumes exact tested tarballs and refuses conflicting integrity", () => {
  const f = fixture();
  try {
    const platforms = [
      "linux-x64",
      "linux-arm64",
      "darwin-x64",
      "darwin-arm64",
      "windows-x64",
      "windows-arm64",
      "",
    ];
    for (const platform of platforms) {
      const name = "herdr-world" + (platform ? "-" + platform : "");
      writeFileSync(
        join(f.root, "package/package.json"),
        JSON.stringify({ name: "@ivoryheart/" + name, version: "0.3.8-rc.1" }),
      );
      expect(
        f.run(
          `tar -czf candidate/npm/ivoryheart-${name}-0.3.8-rc.1.tgz package`,
        ).exitCode,
      ).toBe(0);
    }
    const script = command(
      "npm-publish",
      "Publish the tested tarballs, retaining matching existing versions",
    );
    expect(f.run(script, { FAIL_PACKAGE: "darwin" }).exitCode).toBe(1);
    expect(
      readFileSync(join(f.root, "published"), "utf8").trim().split("\n"),
    ).toHaveLength(2);
    expect(f.run(script).exitCode).toBe(0);
    const published = readFileSync(join(f.root, "published"), "utf8");
    expect(new Set(published.trim().split("\n")).size).toBe(7);
    expect(published.trim().split("\n").at(-1)).toBe(
      "@ivoryheart/herdr-world@0.3.8-rc.1",
    );
    expect(f.run(script).exitCode).toBe(0);
    expect(readFileSync(join(f.root, "published"), "utf8")).toBe(published);
    const registry = JSON.parse(
      readFileSync(join(f.root, "registry.json"), "utf8"),
    );
    registry["@ivoryheart/herdr-world-linux-arm64@0.3.8-rc.1"] =
      "sha512-conflict";
    writeFileSync(join(f.root, "registry.json"), JSON.stringify(registry));
    expect(f.run(script).exitCode).toBe(1);
    expect(f.run(script, { API_FAIL: "1" }).exitCode).toBe(1);
  } finally {
    f.cleanup();
  }
});

test("tap recovery reuses only this tap's standard-action proposal, never a fork or unrelated branch", () => {
  const f = fixture();
  try {
    const script = command(
      "homebrew-pr",
      "Find an existing tap proposal or already merged Formula",
    );
    const output = join(f.root, "outputs");
    const inspect = (pulls: unknown[]) => {
      writeFileSync(output, "");
      return f.run(script, {
        GITHUB_OUTPUT: output,
        TAP_PRS: JSON.stringify(pulls),
      });
    };
    const title = "herdr-world-rc 0.3.8-rc.1";
    const branch = "update-herdr-world-rc.rb-123";
    expect(
      inspect([{ title, headRefName: "main", isCrossRepository: true }])
        .exitCode,
    ).toBe(0);
    expect(readFileSync(output, "utf8")).toContain("branch=\n");
    expect(
      inspect([{ title, headRefName: branch, isCrossRepository: false }])
        .exitCode,
    ).toBe(0);
    expect(readFileSync(output, "utf8")).toContain(`branch=${branch}\n`);
    expect(
      inspect([{ title, headRefName: "main", isCrossRepository: false }])
        .exitCode,
    ).toBe(1);
    expect(
      inspect([
        { title, headRefName: branch, isCrossRepository: false },
        {
          title,
          headRefName: "update-herdr-world-rc.rb-456",
          isCrossRepository: false,
        },
      ]).exitCode,
    ).toBe(1);
  } finally {
    f.cleanup();
  }
});

const tapStep = (name: string) =>
  jobs["homebrew-pr"].steps.find((step: any) => step.name === name);
const MERGE_STEP = "Merge the tap PR once its macOS checks pass";

function tapMerge() {
  const f = fixture();
  const branch = "update-herdr-world-rc.rb-123";
  const sha = "0123abcd";
  const url = "https://github.com/IvoryHeart/homebrew-tap/pull/42";
  const files: Record<string, string> = {
    "Formula/herdr-world-rc.rb": "tested RC Formula\n",
    ".github/scripts/check-homebrew-runtime.rb": "tested tap check\n",
    ".github/workflows/herdr-world.yml": "tested tap workflow\n",
  };
  const place = (dir: string, overrides: Record<string, string> = {}) => {
    for (const [file, content] of Object.entries({ ...files, ...overrides })) {
      mkdirSync(join(dir, file, ".."), { recursive: true });
      writeFileSync(join(dir, file), content);
    }
  };
  place(join(f.root, "candidate/tap"));
  place(join(f.root, "tap-refs", sha));
  const pull = (extra: Record<string, unknown> = {}) => ({
    number: 42,
    title: "herdr-world-rc 0.3.8-rc.1",
    html_url: url,
    base: { ref: "main" },
    head: {
      ref: branch,
      sha,
      repo: { full_name: "IvoryHeart/homebrew-tap" },
    },
    ...extra,
  });
  const check = (machine: string, status: string, conclusion?: string) => ({
    name: `Herdr reuse (${machine})`,
    status,
    conclusion: conclusion ?? null,
  });
  const green = [
    check("macos-15", "completed", "success"),
    check("macos-15-intel", "completed", "success"),
  ];
  const merge = (
    checkRuns: unknown[][],
    pulls: unknown[] = [pull()],
    extra: Record<string, string> = {},
  ) => {
    rmSync(join(f.root, "check-polls"), { force: true });
    rmSync(join(f.root, "clock"), { force: true });
    writeFileSync(join(f.root, "summary"), "");
    return f.run(tapStep(MERGE_STEP).run, {
      FORMULA: "herdr-world-rc",
      BRANCH: branch,
      TAP_CHECK_WAIT_SECONDS: "600",
      TAP_CHECK_POLL_SECONDS: "30",
      GITHUB_STEP_SUMMARY: join(f.root, "summary"),
      CHECK_RUNS: JSON.stringify(checkRuns),
      TAP_PULLS: JSON.stringify(pulls),
      ...extra,
    });
  };
  const merges = () => {
    try {
      return readFileSync(join(f.root, "merges"), "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
    } catch {
      return [];
    }
  };
  const polls = () => {
    try {
      return Number(readFileSync(join(f.root, "check-polls"), "utf8"));
    } catch {
      return 0;
    }
  };
  return {
    ...f,
    sha,
    url,
    pull,
    check,
    green,
    merge,
    merges,
    polls,
    place,
    summary: () => readFileSync(join(f.root, "summary"), "utf8"),
  };
}

test("the tap PR merges at the tested head only after both macOS checks pass", () => {
  const t = tapMerge();
  try {
    const merged = t.merge([
      [],
      [t.check("macos-15", "queued"), t.check("macos-15-intel", "queued")],
      [
        t.check("macos-15", "completed", "success"),
        t.check("macos-15-intel", "in_progress"),
      ],
      [
        ...t.green,
        { name: "Other tap check", status: "completed", conclusion: "skipped" },
      ],
    ]);
    expect(merged.exitCode).toBe(0);
    expect(t.polls()).toBe(4);
    expect(t.merges()).toEqual([
      [
        "pr",
        "merge",
        "42",
        "-R",
        "IvoryHeart/homebrew-tap",
        "--squash",
        "--match-head-commit",
        t.sha,
      ],
    ]);
    expect(merged.stdout.toString()).toContain(
      `Merged Homebrew tap PR ${t.url}`,
    );
  } finally {
    t.cleanup();
  }
});

// Each scenario starts from its own fixture, so each is its own test case.
type TapMerge = ReturnType<typeof tapMerge>;
for (const [reason, runs] of [
  [
    "Herdr reuse (macos-15-intel) concluded failure",
    (t) => [
      t.check("macos-15", "completed", "success"),
      t.check("macos-15-intel", "completed", "failure"),
    ],
  ],
  [
    "Herdr reuse (macos-15) concluded cancelled",
    (t) => [
      t.check("macos-15", "completed", "cancelled"),
      t.check("macos-15-intel", "in_progress"),
    ],
  ],
  [
    "Herdr reuse (macos-15) concluded skipped",
    (t) => [t.check("macos-15", "completed", "skipped"), t.green[1]],
  ],
  [
    "Other tap check concluded timed_out",
    (t) => [
      ...t.green,
      { name: "Other tap check", status: "completed", conclusion: "timed_out" },
    ],
  ],
] as [string, (t: TapMerge) => unknown[]][]) {
  test(`a failed, cancelled or skipped tap check leaves the PR open and names it: ${reason}`, () => {
    const t = tapMerge();
    try {
      const failed = t.merge([runs(t)]);
      expect(failed.exitCode).toBe(1);
      expect(failed.stdout.toString()).toContain(t.url);
      expect(failed.stdout.toString()).toContain(reason);
      expect(t.summary()).toContain(
        `Homebrew tap PR ${t.url}: ${reason}; not merged.`,
      );
    } finally {
      t.cleanup();
    }
  });
}

// Never gets a runner, a required check never appears, or one stays queued.
for (const [scenario, runs] of [
  ["no check appears", () => []],
  ["the Intel check never appears", (t) => [t.green[0]]],
  [
    "the Intel check stays queued",
    (t) => [t.green[0], t.check("macos-15-intel", "queued")],
  ],
] as [string, (t: TapMerge) => unknown[]][]) {
  test(`a never-started tap check leaves the PR open and names it: ${scenario}`, () => {
    const t = tapMerge();
    try {
      const timedOut = t.merge([runs(t)]);
      expect(timedOut.exitCode).toBe(1);
      expect(t.polls()).toBe(21);
      expect(timedOut.stdout.toString()).toContain(
        `Homebrew tap PR ${t.url}: macOS checks did not finish within 10 minutes`,
      );
      expect(timedOut.stdout.toString()).toContain(
        "Herdr reuse (macos-15-intel)",
      );
    } finally {
      t.cleanup();
    }
  });
}

test("a refused squash merge leaves the tap PR open", () => {
  const t = tapMerge();
  try {
    const refused = t.merge([t.green], [t.pull()], { MERGE_FAIL: "1" });
    expect(refused.exitCode).toBe(1);
    expect(refused.stdout.toString()).toContain("refused the squash merge");
    expect(t.merges()).toEqual([]);
  } finally {
    t.cleanup();
  }
});

test("the tap merge refuses any head or proposal that is not this run's tested Formula", () => {
  const t = tapMerge();
  try {
    t.place(join(t.root, "tap-refs", t.sha), {
      "Formula/herdr-world-rc.rb": "edited Formula\n",
    });
    const edited = t.merge([t.green]);
    expect(edited.exitCode).toBe(1);
    expect(edited.stdout.toString()).toContain(
      `Homebrew tap PR ${t.url}: Formula/herdr-world-rc.rb at ${t.sha} is not the file this release tested`,
    );
    expect(t.polls()).toBe(0);
    t.place(join(t.root, "tap-refs", t.sha));
    const other = (head: Record<string, unknown>) =>
      t.pull({ head: { ...t.pull().head, ...head } });
    for (const pulls of [
      [],
      [t.pull({ title: "herdr-world 0.3.8" })],
      [other({ repo: { full_name: "someone/homebrew-tap" } })],
      [other({ ref: "update-herdr-world-rc.rb-456" })],
      [t.pull({ base: { ref: "other" } })],
      [t.pull(), t.pull({ number: 43 })],
    ]) {
      const refused = t.merge([t.green], pulls);
      expect(refused.exitCode).toBe(1);
      expect(refused.stdout.toString()).toContain("nothing merged");
    }
    expect(t.merge([t.green], [t.pull()], { API_FAIL: "1" }).exitCode).toBe(1);
    expect(t.merges()).toEqual([]);
  } finally {
    t.cleanup();
  }
});

test("a rerun reusing the open tap proposal merges it once its checks pass", () => {
  const t = tapMerge();
  try {
    expect(
      t.merge([[t.check("macos-15", "completed", "cancelled"), t.green[1]]])
        .exitCode,
    ).toBe(1);
    expect(t.merges()).toEqual([]);
    // Re-run failed jobs: the tap step finds the same proposal branch, the
    // owner has re-run the tap check, and the same PR merges once.
    expect(t.merge([t.green]).exitCode).toBe(0);
    expect(t.merges()).toHaveLength(1);
  } finally {
    t.cleanup();
  }
});

test("an already merged Formula skips every tap write, including the merge", () => {
  const t = tapMerge();
  try {
    const output = join(t.root, "outputs");
    writeFileSync(output, "");
    mkdirSync(join(t.root, "tap-refs/main/Formula"), { recursive: true });
    writeFileSync(
      join(t.root, "tap-refs/main/Formula/herdr-world-rc.rb"),
      "tested RC Formula\n",
    );
    expect(
      t.run(
        tapStep("Find an existing tap proposal or already merged Formula").run,
        { GITHUB_OUTPUT: output },
      ).exitCode,
    ).toBe(0);
    expect(readFileSync(output, "utf8")).toContain("merged=true\n");
    const steps = jobs["homebrew-pr"].steps;
    const writes = steps.slice(
      steps.findIndex((step: any) => step.id === "tap") + 1,
    );
    expect(writes.at(-1).name).toBe(MERGE_STEP);
    for (const step of writes)
      expect(step.if).toContain("steps.tap.outputs.merged != 'true'");
    expect(tapStep(MERGE_STEP).env.GH_TOKEN).toBe(
      "${{ secrets.HOMEBREW_TAP_TOKEN }}",
    );
    // Label completion still follows the whole tap job, merge included.
    expect(jobs["release-label"].needs).toContain("homebrew-pr");
  } finally {
    t.cleanup();
  }
});

test("the merge waits for exactly the checks the shipped tap workflow defines", () => {
  const tap = Bun.YAML.parse(
    readFileSync("scripts/homebrew-tap-workflow.yml", "utf8"),
  ) as any;
  const job = tap.jobs.ownership;
  const names = job.strategy.matrix.runner.map((runner: string) =>
    job.name.replace("${{ matrix.runner }}", runner),
  );
  expect(names).toEqual([
    "Herdr reuse (macos-15)",
    "Herdr reuse (macos-15-intel)",
  ]);
  expect(tapStep(MERGE_STEP).run).toContain(
    `required='${JSON.stringify(names)}'`,
  );
});
