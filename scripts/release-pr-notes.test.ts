import { expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  applyCuratedNotes,
  curatedNotes,
  RELEASE_BRANCH,
  releasePrNote,
  substituteChangelog,
  withNote,
  type Gh,
} from "./release-pr-notes";

const GENERATED = `# Changelog

Intro paragraph.

## [9.9.9](https://example.invalid/compare/v9.9.8...v9.9.9) (2026-12-29)


### Features

* generated feature ([#1](https://example.invalid/issues/1))

## [9.9.8](https://example.invalid/compare/v9.9.7...v9.9.8) (2026-12-01)

### Added

- Older curated line.
`;

const CURATED = `# 9.9.9 — changes since 9.9.8

### Changes you may notice

- A synthetic notice.

### Added

- A synthetic feature.
`;

const RELEASE_TEXT = "# Herdr World 9.9.9\n\nSynthetic release text.\n";

function fixtureRoot(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "release-pr-notes-"));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

/** A fake `gh` serving one open release PR and recording every write. */
function fakeGh(
  version: string,
  changelog = GENERATED,
  body = "Generated body.",
) {
  const state = { changelog, body, puts: [] as any[], patches: [] as any[] };
  const encode = (text: string) => Buffer.from(text, "utf8").toString("base64");
  const gh: Gh = (args, input) => {
    if (args[0] === "pr" && args[1] === "list") {
      expect(args).toContain(RELEASE_BRANCH);
      return JSON.stringify([{ number: 7, isCrossRepository: false }]);
    }
    const [, ...rest] = args;
    const method = rest[0] === "-X" ? rest[1] : "GET";
    const path = rest[0] === "-X" ? rest[2] : rest[0];
    if (
      method === "GET" &&
      path ===
        `repos/example/project/contents/version.txt?ref=${RELEASE_BRANCH}`
    )
      return JSON.stringify({ content: encode(`${version}\n`), sha: "v1" });
    if (
      method === "GET" &&
      path ===
        `repos/example/project/contents/CHANGELOG.md?ref=${RELEASE_BRANCH}`
    )
      return JSON.stringify({ content: encode(state.changelog), sha: "c1" });
    if (method === "GET" && path === "repos/example/project/pulls/7")
      return JSON.stringify({ body: state.body });
    if (
      method === "PUT" &&
      path === "repos/example/project/contents/CHANGELOG.md"
    ) {
      const payload = JSON.parse(input!);
      state.puts.push(payload);
      state.changelog = Buffer.from(payload.content, "base64").toString("utf8");
      return "{}";
    }
    if (method === "PATCH" && path === "repos/example/project/pulls/7") {
      const payload = JSON.parse(input!);
      state.patches.push(payload);
      state.body = payload.body;
      return "{}";
    }
    throw new Error(`unexpected gh ${args.join(" ")}`);
  };
  return { gh, state };
}

test("a curated changelog replaces only its version's generated entries", () => {
  const result = substituteChangelog(GENERATED, "9.9.9", CURATED);
  expect(result).toBe(`# Changelog

Intro paragraph.

## [9.9.9](https://example.invalid/compare/v9.9.8...v9.9.9) (2026-12-29)

### Changes you may notice

- A synthetic notice.

### Added

- A synthetic feature.

## [9.9.8](https://example.invalid/compare/v9.9.7...v9.9.8) (2026-12-01)

### Added

- Older curated line.
`);
  expect(substituteChangelog(result, "9.9.9", CURATED)).toBe(result);
  // The last section keeps a single trailing newline.
  const last = substituteChangelog(GENERATED, "9.9.8", "# t\n\n- New.\n");
  expect(
    last.endsWith(
      "## [9.9.8](https://example.invalid/compare/v9.9.7...v9.9.8) (2026-12-01)\n\n- New.\n",
    ),
  ).toBe(true);
  expect(() => substituteChangelog(GENERATED, "9.9.10", CURATED)).toThrow();
});

test("release PR with curated files uses them; a stable release without them keeps generated notes and says so", () => {
  const curatedRoot = fixtureRoot({
    "docs/changelog/v9.9.9.md": CURATED,
    "docs/releases/v9.9.9.md": RELEASE_TEXT,
  });
  const emptyRoot = fixtureRoot({});
  try {
    const curated = fakeGh("9.9.9");
    const first = applyCuratedNotes(curated.gh, "example/project", curatedRoot);
    expect(first).toMatchObject({
      pr: 7,
      version: "9.9.9",
      changelogUpdated: true,
    });
    expect(curated.state.puts).toHaveLength(1);
    expect(curated.state.puts[0]).toMatchObject({
      sha: "c1",
      branch: RELEASE_BRANCH,
    });
    expect(curated.state.changelog).toBe(
      substituteChangelog(GENERATED, "9.9.9", CURATED),
    );
    expect(curated.state.changelog).not.toContain("generated feature");
    expect(curated.state.body).toContain("Generated body.");
    expect(curated.state.body).toContain(
      "CHANGELOG.md for 9.9.9 is `docs/changelog/v9.9.9.md`.",
    );
    expect(curated.state.body).toContain(
      "The GitHub release text is `docs/releases/v9.9.9.md`.",
    );
    // A rerun with nothing new writes nothing.
    applyCuratedNotes(curated.gh, "example/project", curatedRoot);
    expect(curated.state.puts).toHaveLength(1);
    expect(curated.state.patches).toHaveLength(1);

    const plain = fakeGh("9.9.9");
    const second = applyCuratedNotes(plain.gh, "example/project", emptyRoot);
    expect(second.changelogUpdated).toBe(false);
    expect(plain.state.puts).toHaveLength(0);
    expect(plain.state.changelog).toBe(GENERATED);
    expect(plain.state.body).toContain(
      "No curated notes for 9.9.9: `docs/changelog/v9.9.9.md` and `docs/releases/v9.9.9.md` are missing",
    );

    // A release candidate without curated files keeps today's PR untouched.
    const rc = fakeGh("9.9.9-rc.1");
    applyCuratedNotes(rc.gh, "example/project", emptyRoot);
    expect(rc.state.puts).toHaveLength(0);
    expect(rc.state.patches).toHaveLength(0);
  } finally {
    rmSync(curatedRoot, { recursive: true, force: true });
    rmSync(emptyRoot, { recursive: true, force: true });
  }
});

test("no open release PR means no writes", () => {
  const gh: Gh = (args) => {
    if (args[0] === "pr") return "[]";
    throw new Error(`unexpected gh ${args.join(" ")}`);
  };
  expect(applyCuratedNotes(gh, "example/project", tmpdir())).toEqual({
    changelogUpdated: false,
  });
});

test("the PR note names what is missing and replaces an earlier note", () => {
  const root = fixtureRoot({ "docs/changelog/v9.9.9.md": CURATED });
  try {
    const note = releasePrNote(curatedNotes(root, "9.9.9"))!;
    expect(note).toContain(
      "CHANGELOG.md for 9.9.9 is `docs/changelog/v9.9.9.md`.",
    );
    expect(note).toContain("`docs/releases/v9.9.9.md` is missing");
    const once = withNote("Body.", note);
    expect(withNote(once, note)).toBe(once);
    expect(withNote(once, "Other.")).not.toContain(note);
    expect(withNote(once, undefined)).toBe("Body.");
    expect(() => curatedNotes(root, "../9.9.9")).toThrow();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("workflows apply the curated notes before CI is dispatched and publish the curated release text", () => {
  const prSteps = (
    Bun.YAML.parse(
      readFileSync(".github/workflows/release-pr.yml", "utf8"),
    ) as any
  ).jobs.prepare.steps;
  const names = prSteps.map((step: any) => step.name);
  const notes = names.indexOf(
    "Use the curated release notes in the release PR",
  );
  expect(notes).toBeGreaterThan(names.indexOf("Prepare the release PR"));
  expect(notes).toBeLessThan(
    names.indexOf("Dispatch checks for the release-please PR"),
  );
  expect(prSteps[notes].run).toBe("bun scripts/release-pr-notes.ts");
  expect(prSteps[notes].env).toEqual({
    GH_TOKEN: "${{ github.token }}",
    GH_REPO: "${{ github.repository }}",
  });

  const publish = (
    Bun.YAML.parse(readFileSync(".github/workflows/release.yml", "utf8")) as any
  ).jobs.publish.steps;
  const step = publish.find(
    (item: any) => item.name === "Use the curated release notes when present",
  );
  const release = publish.find((item: any) =>
    item.uses?.startsWith("softprops/action-gh-release@"),
  );
  expect(release.with.body_path).toBe("${{ steps.notes.outputs.path }}");
  expect(release.with.generate_release_notes).toBe(
    "${{ steps.notes.outputs.path == '' }}",
  );
  expect(
    publish.findIndex((item: any) =>
      item.uses?.startsWith("actions/checkout@"),
    ),
  ).toBeLessThan(publish.indexOf(step));
  const root = fixtureRoot({ "docs/releases/v9.9.9.md": RELEASE_TEXT });
  try {
    const run = (tag: string) => {
      const output = join(root, `output-${tag}`);
      writeFileSync(output, "");
      const result = Bun.spawnSync(["bash", "-euc", step.run], {
        cwd: root,
        env: { ...process.env, TAG: tag, GITHUB_OUTPUT: output },
        stdout: "pipe",
        stderr: "pipe",
      });
      expect(result.exitCode).toBe(0);
      return readFileSync(output, "utf8");
    };
    expect(run("v9.9.9")).toBe("path=docs/releases/v9.9.9.md\n");
    expect(run("v9.9.8")).toBe("");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
