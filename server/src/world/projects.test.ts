import { afterEach, expect, test } from "bun:test";
import type { TopologyConnection } from "../sources/links";
import type { RunProcess } from "../sources/github";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock, systemScheduler } from "../service/clock";
import { runProcessWithCodeTimeout } from "../utils/process-utils";
import {
  openFolders,
  parseFolderReading,
  profileCheckoutHost,
  WorldProjects,
} from "./projects";

const connection = (
  id: string,
  workspaces: Record<string, unknown>[],
  panes: Record<string, unknown>[] = [],
  stale = false,
): TopologyConnection => ({
  connection_id: id,
  generation: 3,
  stale,
  snapshot: { workspaces, panes },
});

/** A synthetic host: what each folder answers; any other folder is gone. */
function host(folders: Record<string, string[]>, hold?: Promise<void>) {
  const calls: string[][] = [];
  const run: RunProcess = async (argv) => {
    calls.push(argv);
    await hold;
    // Over SSH the script is quoted once more for the login shell.
    const script = argv.at(-1)!.replaceAll(`'\\''`, "'");
    const path = script.match(/^p='(.+)'$/mu)?.[1] ?? "";
    return {
      code: 0,
      stdout: `${(folders[path] ?? ["missing"]).join("\n")}\n`,
      stderr: "",
    };
  };
  return { run, calls };
}
const remote = (repo: string, name = "origin") =>
  `${name}\thttps://github.com/${repo}.git (fetch)`;
const checkout = (path: string, repo?: string) => [
  `checkout ${path}`,
  "common .git",
  ...(repo ? [remote(repo)] : []),
];
const time = { now: systemClock.now, scheduler: systemScheduler };
const local = () => ({ kind: "local" }) as const;

test("a room's folder is its checkout, else its own, else its first terminal's", () => {
  const { folders, omitted } = openFolders(
    [
      connection(
        "local",
        [
          {
            workspace_id: "w1",
            cwd: "/work/ignored",
            worktree: { checkout_path: "/work/widgets-feature" },
          },
          { workspace_id: "w2", cwd: "/work/gadgets" },
          { workspace_id: "w3" },
          { workspace_id: "w4", cwd: "relative/path" },
          { workspace_id: "w5", cwd: "/work/gadgets" },
        ],
        [{ workspace_id: "w3", cwd: "/work/notes" }],
      ),
      // A failed host's cached topology is stale: it opens no lane.
      connection("gone", [{ workspace_id: "w1", cwd: "/work/old" }], [], true),
    ],
    64,
  );
  expect(omitted).toBe(0);
  expect(folders.map((f) => [f.path, f.rooms, f.generation])).toEqual([
    ["/work/widgets-feature", 1, 3],
    ["/work/gadgets", 2, 3],
    ["/work/notes", 1, 3],
  ]);
});

test("folders past the limit are counted, not dropped silently", () => {
  const workspaces = Array.from({ length: 5 }, (_, index) => ({
    workspace_id: `w${index}`,
    cwd: `/work/p${index}`,
  }));
  const { folders, omitted } = openFolders(
    [connection("local", workspaces)],
    3,
  );
  expect(folders).toHaveLength(3);
  expect(omitted).toBe(2);
});

test("a checkout's GitHub remote is origin's first; without one it keeps its folder's name", () => {
  expect(
    parseFolderReading(
      [
        "checkout /work/widgets",
        "common .git",
        remote("Upstream-Org/Widgets", "upstream"),
        remote("Example-Org/Widgets"),
      ].join("\n"),
    ),
  ).toEqual({
    checkout: {
      root: "/work/widgets",
      name: "widgets",
      repo: "example-org/widgets",
    },
    inside: [],
    more: 0,
    problem: null,
  });
  // A linked worktree is its repository, by its main folder.
  expect(
    parseFolderReading(
      "checkout /work/trees/fix-1\ncommon /work/notes/.git\nmirror\thttps://git.example.com/a/notes.git (fetch)\n",
    ),
  ).toMatchObject({
    checkout: { root: "/work/notes", name: "notes", repo: null },
    problem: "no_github",
  });
  expect(parseFolderReading("")).toMatchObject({ problem: "not_git" });
  expect(parseFolderReading("no-git\n").problem).toBe("git_missing");
  expect(parseFolderReading("unreadable\n").problem).toBe("unreadable");
});

test("open projects: one per repository, a parent folder's repositories its own, the rest with why", async () => {
  const { run, calls } = host({
    "/work/widgets": checkout("/work/widgets", "example-org/widgets"),
    "/work/widgets-feature": checkout(
      "/work/widgets-feature",
      "example-org/widgets",
    ),
    "/work/scratch": checkout("/work/scratch"),
    "/srv/plain-folder": [],
    "/work/suite": [
      "child /work/suite/widgets",
      remote("example-org/widgets"),
      "child /work/suite/gears",
      remote("example-org/gears"),
      "child /work/suite/gears-fix",
      remote("example-org/gears"),
      "child /work/suite/local-only",
      "more 2",
    ],
    "/srv/zebra": checkout("/srv/zebra", "example-org/zebra"),
  });
  const projects = new WorldProjects({
    ...time,
    run,
    hostOf: (id) =>
      id === "local"
        ? { kind: "local" }
        : id === "remote"
          ? { kind: "ssh", destination: "devbox" }
          : null,
    topology: async () => [
      connection("local", [
        { workspace_id: "w1", cwd: "/work/widgets" },
        { workspace_id: "w2", cwd: "/work/widgets-feature" },
        { workspace_id: "w3", cwd: "/work/scratch" },
        // Before `git init`: still an open project, without a repository.
        {
          workspace_id: "w4",
          cwd: "/srv/plain-folder",
          label: "raw",
          name: "Plain",
        },
        { workspace_id: "w5", cwd: "/work/suite" },
      ]),
      connection("remote", [{ workspace_id: "r1", cwd: "/srv/zebra" }]),
      // A connection World cannot read folders on: shown, not dropped.
      connection("unknown", [{ workspace_id: "u1", cwd: "/srv/elsewhere" }]),
    ],
  });
  const open = await projects.open();
  const row = (repo: string, rooms: number, within: string | null = null) => ({
    repo,
    name: repo.split("/")[1]!,
    rooms,
    within,
    problem: null,
  });
  expect(open.projects.slice(0, 3)).toEqual([
    row("example-org/gears", 1, "suite"),
    row("example-org/widgets", 3),
    row("example-org/zebra", 1),
  ]);
  expect(
    open.projects.slice(3).map((p) => [p.name, p.repo, p.problem!.kind]),
  ).toEqual([
    ["elsewhere", null, "unreadable"],
    ["plain-folder", null, "not_git"],
    ["scratch", null, "no_github"],
  ]);
  // The room to open, as `herdr-world open` targets it.
  expect(open.projects[4]!.problem).toEqual({
    kind: "not_git",
    reason: "World found no Git repository in its folder.",
    room: {
      connection_id: "local",
      generation: 3,
      workspace_id: "w4",
      name: "Plain",
    },
  });
  expect([open.pending, open.omitted]).toEqual([0, 2]);
  // The remote room is read on its own host, over SSH.
  expect(
    calls.some((argv) => argv[0] === "ssh" && argv.includes("devbox")),
  ).toBe(true);
  // Cached: a second read asks Git nothing.
  const count = calls.length;
  await projects.open();
  expect(calls.length).toBe(count);
});

test("a room whose folder is gone is read where its terminals work", async () => {
  const { run } = host({
    "/work/notes": checkout("/work/notes"),
    "/work/gears/trees/fix-2": checkout(
      "/work/gears/trees/fix-2",
      "example-org/gears",
    ),
  });
  const projects = new WorldProjects({
    ...time,
    run,
    hostOf: local,
    topology: async () => [
      connection(
        "local",
        [
          { workspace_id: "w1", cwd: "/work/gears/trees/fix-1" },
          { workspace_id: "w2", cwd: "/tmp/demo" },
        ],
        [
          { workspace_id: "w1", cwd: "/work/notes" },
          { workspace_id: "w1", cwd: "/work/gears/trees/fix-2" },
          { workspace_id: "w2", cwd: "/tmp/demo" },
        ],
      ),
    ],
  });
  expect(
    (await projects.open()).projects.map((p) => [
      p.repo ?? p.name,
      p.problem?.kind,
    ]),
  ).toEqual([
    ["example-org/gears", undefined],
    ["demo", "folder_missing"],
  ]);
});

test("a retry reads only the unresolved folders again", async () => {
  let failing = true;
  let now = 100_000;
  const asked: string[] = [];
  const { run } = host({
    "/work/widgets": checkout("/work/widgets", "example-org/widgets"),
    "/work/zebra": checkout("/work/zebra", "example-org/zebra"),
  });
  const projects = new WorldProjects({
    ...time,
    run: async (argv, timeout) => {
      const path = argv.at(-1)!.includes("/work/zebra") ? "zebra" : "widgets";
      asked.push(path);
      if (failing && path === "zebra") throw new Error("timed out");
      return run(argv, timeout);
    },
    now: () => now,
    hostOf: local,
    topology: async () => [
      connection("local", [
        { workspace_id: "w1", cwd: "/work/widgets" },
        { workspace_id: "w2", cwd: "/work/zebra" },
      ]),
    ],
  });
  const first = await projects.open();
  expect(first.projects.at(-1)!.problem?.kind).toBe("unreadable");
  failing = false;
  now += 6_000;
  await projects.open();
  expect(asked).toHaveLength(2);
  const again = await projects.open(true);
  expect(asked.slice(2)).toEqual(["zebra"]);
  expect(again.projects.map((p) => p.repo)).toEqual([
    "example-org/widgets",
    "example-org/zebra",
  ]);
});

test("a project that closes leaves; slow folders are pending, then join", async () => {
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  let workspaces: Record<string, unknown>[] = [
    { workspace_id: "w1", cwd: "/work/widgets" },
  ];
  const { run } = host(
    { "/work/widgets": checkout("/work/widgets", "example-org/widgets") },
    hold,
  );
  const projects = new WorldProjects({
    ...time,
    run,
    hostOf: local,
    topology: async () => [connection("local", workspaces)],
    waitMs: 0,
  });
  expect(await projects.open()).toEqual({
    projects: [],
    pending: 1,
    omitted: 0,
  });
  release();
  await hold;
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect((await projects.open()).projects).toHaveLength(1);
  workspaces = [];
  expect((await projects.open()).projects).toEqual([]);
});

const cleanup: string[] = [];
afterEach(() => {
  for (const root of cleanup.splice(0))
    rmSync(root, { recursive: true, force: true });
});

test("real folders: worktrees join their repository, a parent lists only what is directly inside", async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "world-projects-")));
  cleanup.push(root);
  const git = (...args: string[]) =>
    expect(
      Bun.spawnSync(["git", ...args], { stdout: "pipe", stderr: "pipe" })
        .exitCode,
    ).toBe(0);
  const repo = (path: string, name?: string) => {
    git("init", "-q", path);
    if (name)
      git(
        "-C",
        path,
        "remote",
        "add",
        "origin",
        `https://github.com/${name}.git`,
      );
  };
  const main = join(root, "it's a suite", "widgets");
  repo(main, "example-org/widgets");
  git(
    "-C",
    main,
    "-c",
    "user.name=Example",
    "-c",
    "user.email=example@example.test",
    "commit",
    "--allow-empty",
    "-qm",
    "synthetic",
  );
  git("-C", main, "worktree", "add", "-q", "--detach", join(root, "tree"));
  repo(join(root, "it's a suite", "notes"));
  repo(join(root, "it's a suite", "deep", "nested"), "example-org/nested");
  mkdirSync(join(main, "docs"));
  mkdirSync(join(root, "empty"));
  const projects = new WorldProjects({
    ...time,
    run: (argv, timeout) => runProcessWithCodeTimeout(argv, timeout, {}),
    hostOf: local,
    topology: async () => [
      connection("local", [
        { workspace_id: "w1", cwd: join(root, "it's a suite") },
        { workspace_id: "w2", cwd: join(root, "empty") },
        { workspace_id: "w3", cwd: join(root, "deleted") },
        // A home folder's repositories are not one project.
        { workspace_id: "w4", cwd: homedir() },
      ]),
    ],
  });
  const open = await projects.open();
  expect(open.projects.filter((p) => p.repo)).toEqual([
    {
      repo: "example-org/widgets",
      name: "widgets",
      rooms: 1,
      within: "it's a suite",
      problem: null,
    },
  ]);
  expect(
    Object.fromEntries(
      open.projects
        .filter((p) => p.problem)
        .map((p) => [p.name, p.problem!.kind]),
    ),
  ).toMatchObject({ empty: "not_git", deleted: "folder_missing" });

  // Every view's project for a folder: the repository, wherever in it.
  const of = await projects.of("local", 3, [
    join(main, "docs"),
    join(root, "tree"),
    join(root, "it's a suite"),
    join(root, "it's a suite", "notes"),
  ]);
  const widgets = { id: "github:example-org/widgets", name: "widgets" };
  expect([...of.values()]).toMatchObject([
    { ...widgets, path: main },
    { ...widgets, path: main },
    { id: `folder:${join(root, "it's a suite")}`, name: "it's a suite" },
    { name: "notes", path: join(root, "it's a suite", "notes") },
  ]);
});

test("real folders: a bare repository beside its worktrees is that repository", async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "world-projects-")));
  cleanup.push(root);
  const git = (...args: string[]) =>
    expect(
      Bun.spawnSync(["git", ...args], { stdout: "pipe", stderr: "pipe" })
        .exitCode,
    ).toBe(0);
  const parent = join(root, "gears");
  const bare = join(parent, ".bare");
  git("init", "-q", "--bare", bare);
  git(
    "-C",
    bare,
    "remote",
    "add",
    "origin",
    "https://github.com/example-org/gears.git",
  );
  writeFileSync(join(parent, ".git"), "gitdir: ./.bare\n");
  git(
    "-C",
    parent,
    "worktree",
    "add",
    "-q",
    "--orphan",
    "-b",
    "main",
    join(parent, "main"),
  );
  const projects = new WorldProjects({
    ...time,
    run: (argv, timeout) => runProcessWithCodeTimeout(argv, timeout, {}),
    hostOf: local,
    topology: async () => [
      connection("local", [
        { workspace_id: "w1", cwd: parent },
        { workspace_id: "w2", cwd: join(parent, "main") },
        { workspace_id: "w3", cwd: bare },
      ]),
    ],
  });
  expect((await projects.open()).projects).toEqual([
    {
      repo: "example-org/gears",
      name: "gears",
      rooms: 3,
      within: null,
      problem: null,
    },
  ]);
  const of = await projects.of("local", 3, [parent, join(parent, "main")]);
  expect([...of.values()].map((one) => one.path)).toEqual([parent, parent]);
});

test("real folders: a dot-named submodule or bare repository does not make its parent the project", async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "world-projects-")));
  cleanup.push(root);
  const git = (...args: string[]) =>
    expect(
      Bun.spawnSync(
        [
          "git",
          "-c",
          "user.name=Example",
          "-c",
          "user.email=example@example.invalid",
          "-c",
          "protocol.file.allow=always",
          ...args,
        ],
        { stdout: "pipe", stderr: "pipe" },
      ).exitCode,
    ).toBe(0);
  const source = join(root, "source");
  git("init", "-q", source);
  git("-C", source, "commit", "-q", "--allow-empty", "-m", "start");
  const outer = join(root, "outer");
  git("init", "-q", outer);
  git("-C", outer, "submodule", "add", "-q", source, ".deps");
  const home = join(root, "home");
  git("clone", "-q", "--bare", source, join(home, ".dotfiles"));
  const tree = join(home, "tree");
  git("-C", join(home, ".dotfiles"), "worktree", "add", "-q", "-b", "t", tree);
  const projects = new WorldProjects({
    ...time,
    run: (argv, timeout) => runProcessWithCodeTimeout(argv, timeout, {}),
    hostOf: local,
    topology: async () => [],
  });
  const deps = join(outer, ".deps");
  const of = await projects.of("local", 3, [deps, tree]);
  expect([...of.values()].map((one) => one.path)).toEqual([deps, tree]);
});

test("one failed read keeps a recent answer, not an old one", async () => {
  let now = 100_000;
  let failing = false;
  const { run } = host({
    "/work/widgets": checkout("/work/widgets", "example-org/widgets"),
  });
  const projects = new WorldProjects({
    scheduler: systemScheduler,
    now: () => now,
    run: async (argv, timeout) => {
      if (failing) throw new Error("timed out");
      return run(argv, timeout);
    },
    hostOf: local,
    topology: async () => [
      connection("local", [{ workspace_id: "w1", cwd: "/work/widgets" }]),
    ],
  });
  const read = async () => (await projects.open()).projects[0]!;
  expect((await read()).repo).toBe("example-org/widgets");
  failing = true;
  now += 61_000;
  expect((await read()).repo).toBe("example-org/widgets");
  now += 5 * 60_000;
  expect((await read()).problem?.kind).toBe("unreadable");
});

test("a room whose folder is gone and whose terminals work outside any project says its folder is gone", async () => {
  const { run } = host({ "/srv/home": [] });
  const projects = new WorldProjects({
    ...time,
    run,
    hostOf: local,
    topology: async () => [
      connection(
        "local",
        [{ workspace_id: "w1", cwd: "/work/old-tree" }],
        [{ workspace_id: "w1", cwd: "/srv/home" }],
      ),
    ],
  });
  expect(
    (await projects.open()).projects.map((p) => [p.name, p.problem?.kind]),
  ).toEqual([["old-tree", "folder_missing"]]);
});

test("folders are read locally or over SSH, in PowerShell on Windows; unknown connections not at all", () => {
  expect(profileCheckoutHost({ type: "local" }, false)).toEqual({
    kind: "local",
  });
  expect(profileCheckoutHost({ type: "local" }, true)).toEqual({
    kind: "local",
    windows: true,
  });
  expect(
    profileCheckoutHost({ type: "ssh", ssh_destination: "devbox" }),
  ).toEqual({ kind: "ssh", destination: "devbox" });
  expect(
    profileCheckoutHost({
      type: "ssh",
      ssh_destination: "devbox",
      remote_platform: "windows",
    }),
  ).toEqual({ kind: "ssh", destination: "devbox", windows: true });
  expect(profileCheckoutHost(undefined)).toBeNull();
});

test("a Windows runtime's projects are read over SSH in PowerShell", async () => {
  const scripts: string[] = [];
  const run: RunProcess = async (argv) => {
    const encoded = argv.at(-1)!.match(/-EncodedCommand (\S+)$/u)?.[1];
    expect(argv[0]).toBe("ssh");
    const script = Buffer.from(encoded!, "base64").toString("utf16le");
    scripts.push(script);
    // cmd.exe, a common SSH shell there, takes 8,191 characters.
    expect(argv.at(-1)!.length).toBeLessThan(8_000);
    const path = Buffer.from(
      script.match(/FromBase64String\('([^']+)'\)/u)![1]!,
      "base64",
    ).toString("utf8");
    return {
      code: 0,
      stdout:
        path === "C:\\work\\zebra"
          ? `checkout C:/work/zebra\r\ncommon .git\r\n${remote("example-org/zebra")}\r\n`
          : path === "D:\\suite"
            ? `child D:\\suite\\gears\r\n${remote("example-org/gears")}\r\n`
            : "missing\r\n",
      stderr: "",
    };
  };
  const projects = new WorldProjects({
    ...time,
    run,
    hostOf: () =>
      profileCheckoutHost({
        type: "ssh",
        ssh_destination: "winbox",
        remote_platform: "windows",
      }),
    topology: async () => [
      connection("win", [
        { workspace_id: "w1", cwd: "C:\\work\\zebra" },
        { workspace_id: "w2", cwd: "D:\\suite" },
        // A quote in a folder name cannot end PowerShell's string.
        { workspace_id: "w3", cwd: "C:\\it's'; rm -r C:\\" },
      ]),
    ],
  });
  expect(
    (await projects.open()).projects.map((p) => [p.repo, p.name, p.within]),
  ).toEqual([
    ["example-org/gears", "gears", "suite"],
    ["example-org/zebra", "zebra", null],
    [null, "it's'; rm -r C:", null],
  ]);
  expect(scripts).toHaveLength(3);
  for (const script of scripts) expect(script).not.toContain("it's");
});
