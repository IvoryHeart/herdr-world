import { expect, test } from "bun:test";
import { SHIPYARD_LIMITS as L } from "../../../shared/shipyard";
import { ShipyardService } from "./service";
import { githubFixture } from "./testing/fixture";
import type { RunProcess } from "../sources/github";
import type { OpenProjects } from "../world/projects";

const open = (repo: string, name = repo.split("/")[1]!) => ({
  repo,
  name,
  rooms: 1,
  within: null,
  problem: null,
});

function setup(
  run?: RunProcess,
  waitMs?: number,
  projects: OpenProjects = {
    projects: [open("example-org/widgets")],
    pending: 0,
    omitted: 0,
  },
) {
  const fixture = githubFixture();
  let now = 100_000,
    enabled = true,
    generation = 0;
  const service = new ShipyardService({
    run: run ?? fixture.run,
    now: () => now,
    source: () => ({ enabled, generation }),
    projects: async () => projects,
    instances: () => ({ items: [], complete: true, detail: null }),
    waitMs,
  });
  return {
    service,
    fixture,
    advance: (ms: number) => {
      now += ms;
    },
    disable: () => {
      enabled = false;
      generation++;
    },
    enable: () => {
      enabled = true;
      generation++;
    },
  };
}

test("cache shares reads, applies cadence and returns defensive copies", async () => {
  const { service, fixture, advance } = setup();
  const a = await service.snapshot("Example-Org/Widgets");
  const count = fixture.calls.length;
  a.data!.releases.items.splice(0);
  expect(
    (await service.snapshot("example-org/widgets", true)).data!.releases.items
      .length,
  ).toBe(2);
  expect(fixture.calls.length).toBe(count);
  advance(L.forcedRefreshMs);
  await service.snapshot("example-org/widgets", true);
  expect(fixture.calls.length).toBe(count * 2);
  advance(L.refreshMs);
  expect(service.current("example-org/widgets").state).toBe("stale");
  service.close();
});

test("failed refresh retains last-success data as stale with safe guidance", async () => {
  let fail = false;
  const fixture = githubFixture();
  const { service, advance } = setup((argv, timeout) =>
    fail
      ? Promise.resolve({
          code: 1,
          stdout: "",
          stderr: "private credential text",
        })
      : fixture.run(argv, timeout),
  );
  const first = await service.snapshot("example-org/widgets");
  fail = true;
  advance(L.forcedRefreshMs);
  const last = await service.snapshot("example-org/widgets", true);
  expect(last.state).toBe("stale");
  expect(last.data).toEqual(first.data);
  expect(last.lastSuccessAt).toBe(first.lastSuccessAt);
  expect(last.checkedAt).toBeGreaterThan(first.checkedAt!);
  expect(JSON.stringify(last)).not.toContain("private credential");
  service.close();
});

test("reads run several at once, within the bound, and disabled generations fence late replies", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const fixture = githubFixture();
  // Every read starts by checking the sign-in, then waits here.
  let started = 0;
  const { service, disable, enable } = setup(async (argv, timeout) => {
    if (argv[1] === "auth") started++;
    await gate;
    return fixture.run(argv, timeout);
  }, 0);
  const pending = await service.snapshot("example-org/widgets");
  expect(pending.refreshing).toBe(true);
  await service.snapshot("example-org/widgets", true);
  const names = Array.from(
    { length: L.concurrentReads + 2 },
    (_, index) => `example-org/other-${index}`,
  );
  for (const name of names) {
    const other = await service.snapshot(name);
    // Each repository is reading (or waiting for a slot) on its own.
    expect(other.refreshing).toBe(true);
    expect(other.retryAfterMs).toBeGreaterThan(0);
  }
  // Let every started read reach its first GitHub call.
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(started).toBe(L.concurrentReads);
  disable();
  expect(service.current("example-org/widgets").state).toBe("disabled");
  enable();
  release();
  await service.snapshot("example-org/widgets");
  expect(service.current("example-org/widgets").data).toBeNull();
  const current = await service.snapshot("example-org/widgets");
  expect(current.state).toBe("fresh");
  service.close();
});

test("the catalog is the open projects, every one, with no silent cut-off", async () => {
  const many = Array.from({ length: 15 }, (_, index) =>
    open(`example-org/project-${String(index).padStart(2, "0")}`),
  );
  const { service } = setup(undefined, undefined, {
    projects: [
      ...many,
      {
        repo: null,
        name: "scratch",
        rooms: 2,
        within: null,
        problem: { kind: "no_github", reason: "No remote.", room: null },
      },
      open("Example-Org/Zebra"),
    ],
    pending: 1,
    omitted: 3,
  });
  // A pipeline read earlier is not a lane: only open projects are.
  await service.snapshot("example-org/elsewhere");
  const catalog = await service.catalog();
  expect(catalog.repositories).toHaveLength(16);
  expect(catalog.repositories.at(-1)).toBe("example-org/zebra");
  expect(catalog.repositories).not.toContain("example-org/elsewhere");
  expect(catalog.projects.find((p) => !p.repo)?.name).toBe("scratch");
  expect(catalog.pending).toBe(1);
  expect(catalog.omitted).toBe(3);
  service.close();
});

/** GitHub that lists releases for `released` and hides `hidden`. */
function releasesOf(released: Set<string>, hidden = new Set<string>()) {
  const fixture = githubFixture();
  const batches: string[][] = [];
  let down = false;
  const run: RunProcess = async (argv, timeout) => {
    const query = argv.at(-1)!;
    if (!query.includes("releases(first: 10,")) {
      const answer = await fixture.run(argv, timeout);
      if ([...released].some((repo) => query.includes(`repos/${repo}/`)))
        return answer;
      if (query.endsWith("/releases/latest"))
        return { code: 1, stdout: "", stderr: "HTTP 404" };
      return query.includes("/releases?")
        ? { ...answer, stdout: "[]" }
        : answer;
    }
    const asked = [
      ...query.matchAll(
        /(r\d+): repository\(owner: "([^"]+)", name: "([^"]+)"\)/gu,
      ),
    ].map(([, key, owner, name]) => [key!, `${owner}/${name}`] as const);
    batches.push(asked.map(([, repo]) => repo));
    if (down) return { code: 1, stdout: "", stderr: "down" };
    return {
      // `gh` exits 1 when any repository is hidden, with the rest answered.
      code: asked.some(([, repo]) => hidden.has(repo)) ? 1 : 0,
      stdout: JSON.stringify({
        data: Object.fromEntries(
          asked.map(([key, repo]) => [
            key,
            hidden.has(repo)
              ? null
              : {
                  releases: {
                    // A draft alone is no release.
                    nodes: [
                      { isDraft: true },
                      ...(released.has(repo) ? [{ isDraft: false }] : []),
                    ],
                  },
                },
          ]),
        ),
      }),
      stderr: "",
    };
  };
  return {
    run,
    batches,
    fixture,
    fail: (value: boolean) => {
      down = value;
    },
  };
}

test("the catalog says which projects have releases, asked in one request and kept a while", async () => {
  const released = new Set(["example-org/widgets"]);
  const github = releasesOf(released, new Set(["example-org/hidden"]));
  const projects = {
    projects: [
      open("example-org/gears"),
      open("example-org/hidden"),
      open("example-org/widgets"),
    ],
    pending: 0,
    omitted: 0,
  };
  const { service, advance, disable } = setup(github.run, undefined, projects);
  const first = await service.catalog();
  expect(first.released).toEqual(["example-org/widgets"]);
  expect(first.releasedPending).toBe(false);
  expect(first.releasedUnknown).toEqual([]);
  expect(github.batches).toEqual([first.repositories]);
  await service.catalog();
  expect(github.batches).toHaveLength(1);
  // One that opens is asked about alone.
  projects.projects.push(open("example-org/zebra"));
  await service.catalog();
  expect(github.batches[1]).toEqual(["example-org/zebra"]);
  // Old answers stand while they are asked again, and when GitHub is down.
  github.fail(true);
  advance(L.releasedRefreshMs);
  expect((await service.catalog()).released).toEqual(["example-org/widgets"]);
  await Promise.resolve();
  expect((await service.catalog()).released).toEqual(["example-org/widgets"]);
  expect(github.batches).toHaveLength(3);
  disable();
  expect((await service.catalog()).released).toEqual([]);
  expect(github.batches).toHaveLength(3);
  service.close();
});

test("a slow release check is pending, never waited out", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const github = releasesOf(new Set(["example-org/widgets"]));
  const { service } = setup(async (argv, timeout) => {
    await gate;
    return github.run(argv, timeout);
  }, 0);
  expect(await service.catalog()).toMatchObject({
    released: [],
    releasedPending: true,
  });
  release();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(await service.catalog()).toMatchObject({
    released: ["example-org/widgets"],
    releasedPending: false,
  });
  service.close();
});

test("a failed release check says so, keeps the batches that answered and is asked again", async () => {
  const many = Array.from({ length: 101 }, (_, index) =>
    open(`example-org/p-${String(index).padStart(3, "0")}`),
  );
  const github = releasesOf(new Set([many[0]!.repo, many[100]!.repo]));
  const { service, advance } = setup(
    (argv, timeout) => {
      github.fail(github.batches.length === 1);
      return github.run(argv, timeout);
    },
    undefined,
    { projects: many, pending: 0, omitted: 0 },
  );
  expect(await service.catalog()).toMatchObject({
    released: [many[0]!.repo],
    releasedPending: false,
    releasedUnknown: [many[100]!.repo],
  });
  // Not hammered; asked again after a minute, for that one alone.
  await service.catalog();
  expect(github.batches).toHaveLength(2);
  advance(L.refreshMs);
  expect(await service.catalog()).toMatchObject({
    released: [many[0]!.repo, many[100]!.repo],
    releasedUnknown: [],
  });
  expect(github.batches[2]).toEqual([many[100]!.repo]);
  service.close();
});

test("a repository without a release is read seldom, until GitHub lists one", async () => {
  const released = new Set<string>();
  const github = releasesOf(released);
  const { service, advance } = setup(github.run);
  const reads = () =>
    github.fixture.calls.filter((argv) => argv[1] === "auth").length;
  expect(
    (await service.snapshot("example-org/widgets")).data!.releases.items,
  ).toEqual([]);
  expect(reads()).toBe(1);
  advance(L.refreshMs * 2);
  expect((await service.snapshot("example-org/widgets")).state).toBe("fresh");
  expect(reads()).toBe(1);
  // Asked by hand, it is read now.
  await service.snapshot("example-org/widgets", true);
  expect(reads()).toBe(2);
  released.add("example-org/widgets");
  advance(L.refreshMs);
  await service.catalog();
  const now = await service.snapshot("example-org/widgets");
  expect(now.data!.releases.items.length).toBeGreaterThan(0);
  expect(reads()).toBe(3);
  service.close();
});

test("repository cache is bounded and unsupported names never reach gh", async () => {
  const { service, fixture } = setup();
  for (let index = 0; index < L.pipelines + 2; index++)
    await service.snapshot(`example-org/repo-${index}`);
  expect(service.current("example-org/repo-0").data).toBeNull();
  const count = fixture.calls.length;
  for (const value of [
    "--help",
    "https://github.com/example-org/widgets",
    "a/..",
    "a/r?host=evil",
    "a/r\nquery",
    "a/b/c",
  ]) {
    await expect(service.snapshot(value)).rejects.toThrow("Repository");
  }
  expect(fixture.calls.length).toBe(count);
  service.close();
});

test("a burst past the bound admits no pipeline while every held one is reading", async () => {
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  const fixture = githubFixture();
  const repos = new Set<string>();
  const { service } = setup(async (argv, timeoutMs) => {
    const repo = argv.join(" ").match(/repos\/([^/\s]+\/[^/?\s]+)/u)?.[1];
    if (repo) repos.add(repo);
    await hold;
    return fixture.run(argv, timeoutMs);
  }, 0);
  const asked = Array.from(
    { length: L.pipelines + 2 },
    (_, index) => `example-org/repo-${index}`,
  );
  const first = await Promise.all(asked.map((repo) => service.snapshot(repo)));
  // The two past the bound wait their turn, asking again soon, unread.
  for (const snapshot of first.slice(-2)) {
    expect(snapshot.refreshing).toBe(true);
    expect(snapshot.retryAfterMs).toBe(L.waitMs);
    expect(snapshot.detail).toContain("waits its turn");
  }
  release();
  // Every admitted read has landed once nothing is refreshing.
  for (
    let index = 0;
    index < 200 && asked.some((repo) => service.current(repo).refreshing);
    index++
  )
    await new Promise((resolve) => setImmediate(resolve));
  expect(repos.size).toBe(L.pipelines);
  expect(repos.has(asked.at(-1)!)).toBe(false);
  expect(service.current(asked.at(-1)!).data).toBeNull();
  // Once reads finish, the waiting one takes a finished one's place.
  await service.snapshot(asked.at(-1)!);
  expect(service.current(asked[0]!).data).toBeNull();
  service.close();
});
