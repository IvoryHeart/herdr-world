import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { shTestHost } from "../host-access/testing/hosts";
import { runtimeSessionFiles } from "../agent/runtime-session-files";
import { describe, expect, test } from "bun:test";
import { type CensusFile } from "../agent/session-census-files";
import type { AgentSessionFileAccess } from "../agent/session-file-access";
import { memoryApartmentsPort } from "../storage/testing/apartments";
import {
  createApartmentsPort,
  type ApartmentsPort,
} from "../storage/apartments-port";
import type { ApartmentResident } from "../../../shared/apartments";
import type { StorageRequest } from "../storage/world-protocol";
import {
  ApartmentCensus,
  CENSUS_INTERVAL_MS,
  CENSUS_QUIET_MS,
  CENSUS_READS_PER_PASS,
} from "./apartment-census";
import { WorldApartments } from "./apartments";

const NOW = Date.UTC(2026, 10, 20, 12);
const HOUR = 60 * 60 * 1000;
const iso = (at: number) => new Date(at).toISOString();
const id = (n: number) =>
  `0f0e0d0c-0000-4000-8000-${String(n).padStart(12, "0")}`;
const jsonl = (records: object[]) =>
  `${records.map((record) => JSON.stringify(record)).join("\n")}\n`;

const claude = (session: string, ask: string, at: number, extra = {}) =>
  jsonl([
    { type: "summary", summary: "Earlier work" },
    {
      type: "user",
      timestamp: iso(at),
      sessionId: session,
      cwd: "/srv/example/project-alpha",
      message: { role: "user", content: ask },
      ...extra,
    },
    {
      type: "assistant",
      timestamp: iso(at + 1000),
      sessionId: session,
      message: {
        role: "assistant",
        content: [{ type: "text", text: "Done." }],
      },
    },
  ]);
const codex = (
  session: string,
  ask: string,
  at: number,
  source: unknown = "cli",
) =>
  jsonl([
    {
      type: "session_meta",
      timestamp: iso(at),
      payload: {
        id: session,
        cwd: "/srv/example/project-beta",
        timestamp: iso(at),
        source,
        // Instructions come first; the census reads past them.
        base_instructions: { text: "x".repeat(150_000) },
      },
    },
    {
      type: "response_item",
      timestamp: iso(at + 1000),
      payload: {
        type: "message",
        role: "user",
        content: [{ type: "input_text", text: ask }],
      },
    },
  ]);
const pi = (session: string, ask: string, at: number) =>
  jsonl([
    {
      type: "session",
      version: 3,
      id: session,
      timestamp: iso(at),
      cwd: "/srv/example/project-gamma",
    },
    {
      type: "message",
      id: "u1",
      timestamp: iso(at + 1000),
      message: { role: "user", content: [{ type: "text", text: ask }] },
    },
  ]);

type Disk = Map<
  string,
  { harness: CensusFile["harness"]; text: string; mtimeMs: number }
>;

/** A host whose harness histories are `disk`, counting what is read. */
function host(disk: Disk) {
  const reads: string[] = [];
  const files = {
    async listCensusFiles() {
      return [...disk].map(([path, file]) => ({
        harness: file.harness,
        path,
        mtimeMs: file.mtimeMs,
        size: file.text.length,
      }));
    },
    async readPrefixes(paths: readonly string[], limit: number) {
      const read = new Map<string, Uint8Array>();
      for (const path of paths) {
        reads.push(path);
        const file = disk.get(path);
        if (file)
          read.set(
            path,
            new TextEncoder().encode(file.text).subarray(0, limit),
          );
      }
      return read;
    },
    async readText() {
      throw new Error("the census reads prefixes only");
    },
  } as unknown as AgentSessionFileAccess;
  return { files, reads };
}

function world(
  disk: Disk,
  wrap: (files: AgentSessionFileAccess) => AgentSessionFileAccess = (files) =>
    files,
  censusPort?: ApartmentsPort,
) {
  let now = NOW;
  const port = censusPort ?? memoryApartmentsPort([], () => now);
  const apartments = new WorldApartments({
    port,
    now: () => now,
    host: (connection) => ({
      label: `host ${connection}`,
      runtime: "herdr-core",
    }),
    publish: () => {},
  });
  const { files: plain, reads } = host(disk);
  const files = wrap(plain);
  const changes: boolean[] = [];
  const census: ApartmentCensus = new ApartmentCensus({
    files: (connection) => (connection === "local" ? files : null),
    host: (connection) => ({
      label: `host ${connection}`,
      runtime: "herdr-core",
    }),
    residents: () => port.list(),
    live: () => apartments.liveSessions(),
    found: (residents) => apartments.found(residents),
    now: () => now,
    readingChanged: () => changes.push(census.reading()),
  });
  return {
    apartments,
    census,
    changes,
    port,
    reads,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe("Apartments hold every agent not running now", () => {
  test("agents in Claude, Codex and Pi histories move in asleep; helpers, running and empty ones do not", async () => {
    const old = NOW - 30 * 24 * HOUR;
    const disk: Disk = new Map([
      [
        "/home/example/.claude/projects/alpha/" + id(1) + ".jsonl",
        {
          harness: "claude",
          text: claude(id(1), "Fix   the\nsynthetic widget", old),
          mtimeMs: old + HOUR,
        },
      ],
      [
        "/home/example/.codex/sessions/2026/10/21/rollout-2026-10-21T09-00-00-" +
          id(2) +
          ".jsonl",
        {
          harness: "codex",
          text: codex(id(2), "Review the storage migration", old),
          mtimeMs: old + 2 * HOUR,
        },
      ],
      [
        "/home/example/.pi/agent/sessions/gamma/2026-10-21_pi-one.jsonl",
        {
          harness: "pi",
          text: pi("pi-one", "Sketch the onboarding copy", old),
          mtimeMs: old + 3 * HOUR,
        },
      ],
      // A Codex subagent is another agent's helper.
      [
        "/home/example/.codex/sessions/2026/10/21/rollout-2026-10-21T09-00-00-" +
          id(3) +
          ".jsonl",
        {
          harness: "codex",
          text: codex(id(3), "Helper", old, { subagent: "review" }),
          mtimeMs: old,
        },
      ],
      // Written a minute ago: it may still be running.
      [
        "/home/example/.claude/projects/alpha/" + id(4) + ".jsonl",
        {
          harness: "claude",
          text: claude(id(4), "Busy", NOW - HOUR),
          mtimeMs: NOW - 60_000,
        },
      ],
      // Running at a desk now.
      [
        "/home/example/.claude/projects/alpha/" + id(5) + ".jsonl",
        {
          harness: "claude",
          text: claude(id(5), "Running", old),
          mtimeMs: old,
        },
      ],
      // No conversation in it.
      [
        "/home/example/.claude/projects/alpha/" + id(6) + ".jsonl",
        {
          harness: "claude",
          text: jsonl([{ type: "summary", summary: "x" }]),
          mtimeMs: old,
        },
      ],
    ]);
    const { apartments, census, reads } = world(disk);
    apartments.fresh(
      "local",
      1,
      [
        {
          pane_id: "p1",
          terminal_id: "t1",
          agent: "claude",
          agent_session: { kind: "id", value: id(5) },
        },
      ],
      NOW,
      [],
    );
    census.request("local");
    await census.settled();
    const residents = apartments.list().residents;
    expect(residents.map((item) => item.session_id).sort()).toEqual(
      [id(1), id(2), "pi-one"].sort(),
    );
    expect(residents.find((item) => item.harness === "claude")).toMatchObject({
      name: "claude",
      cwd: "/srv/example/project-alpha",
      connection_id: "local",
      connection_label: "host local",
      runtime: "herdr-core",
      terminal_id: `session:${id(1)}`,
      first_seen_at: old,
      moved_out_at: old + HOUR,
      move_out: "found",
      summary: "Fix the synthetic widget",
      room: null,
      tab: null,
      links: [],
    });
    expect(residents.find((item) => item.harness === "codex")).toMatchObject({
      cwd: "/srv/example/project-beta",
      summary: "Review the storage migration",
    });
    expect(residents.find((item) => item.harness === "pi")).toMatchObject({
      cwd: "/srv/example/project-gamma",
      summary: "Sketch the onboarding copy",
    });
    // The recent file is not read at all.
    expect(reads.some((path) => path.includes(id(4)))).toBe(false);
  });

  test("a resident whose session runs again is hidden until it stops", async () => {
    const old = NOW - 24 * HOUR;
    const path = `/home/example/.claude/projects/alpha/${id(7)}.jsonl`;
    const disk: Disk = new Map([
      [
        path,
        {
          harness: "claude",
          text: claude(id(7), "Resume me", old),
          mtimeMs: old,
        },
      ],
    ]);
    const { apartments, census } = world(disk);
    census.request("local");
    await census.settled();
    expect(apartments.list().residents).toHaveLength(1);
    const before = apartments.list().revision;
    const running = {
      pane_id: "p1",
      terminal_id: "t1",
      agent: "claude",
      agent_session: { kind: "id", value: id(7) },
    };
    apartments.fresh("local", 1, [running], NOW, []);
    expect(apartments.list().residents).toEqual([]);
    expect(apartments.list().revision).toBeGreaterThan(before);
    apartments.complete("local", 1, []);
    await apartments.settled();
    // Its end was seen: it lives here again, ended, once.
    expect(apartments.list().residents).toMatchObject([
      { session_id: id(7), move_out: "ended" },
    ]);
  });

  test("a resumed resident whose agent left for a shell is shown again", async () => {
    const old = NOW - 24 * HOUR;
    const path = `/home/example/.claude/projects/alpha/${id(10)}.jsonl`;
    const disk: Disk = new Map([
      [
        path,
        {
          harness: "claude",
          text: claude(id(10), "Resume me", old),
          mtimeMs: old,
        },
      ],
    ]);
    const { apartments, census } = world(disk);
    census.request("local");
    await census.settled();
    const running = {
      pane_id: "p1",
      terminal_id: "t1",
      agent: "claude",
      agent_session: { kind: "id", value: id(10) },
    };
    apartments.fresh("local", 1, [running], NOW, []);
    expect(apartments.list().residents).toEqual([]);
    // The agent exits; its terminal stays open with a shell.
    const before = apartments.list().revision;
    apartments.fresh(
      "local",
      1,
      [{ pane_id: "p1", terminal_id: "t1" }],
      NOW,
      [],
    );
    expect(apartments.list().residents).toMatchObject([{ session_id: id(10) }]);
    expect(apartments.list().revision).toBeGreaterThan(before);
    // Started again in the same terminal: hidden again.
    apartments.fresh("local", 1, [running], NOW, []);
    expect(apartments.list().residents).toEqual([]);
  });

  test("recent conversations are not read, and a history of more than 5,000 is read whole", async () => {
    const old = NOW - 24 * HOUR;
    const disk: Disk = new Map();
    // Conversations still being written are skipped.
    for (let n = 0; n < 50; n += 1)
      disk.set(`/home/example/.claude/projects/busy/${id(1000 + n)}.jsonl`, {
        harness: "claude",
        text: claude(id(1000 + n), "Busy", NOW),
        mtimeMs: NOW - 1000 - n,
      });
    // More past conversations than the old 5,000-row table held.
    const past = 5_001;
    for (let n = 0; n < past; n += 1)
      disk.set(`/home/example/.claude/projects/alpha/${id(10_000 + n)}.jsonl`, {
        harness: "claude",
        text: claude(id(10_000 + n), "Find me", old - n),
        mtimeMs: old - n,
      });
    // This case exercises the real census and published list at full history
    // size. Record its writes at the storage boundary instead of running the
    // SQL writer and rereading all agent facts after each 100-row batch. The
    // other cases below retain the real store for dedupe, updates and evictions.
    // storage/apartments.test.ts keeps the 5,001-resident real-store round trip
    // separately, using the port's full found-write batches.
    const port = createApartmentsPort(
      [],
      async <T>(request: StorageRequest) => {
        if (request.type !== "apartments" || request.operation.type !== "found")
          throw new Error("expected census write");
        // A write returns only the residents it changed (#1740).
        const residents: ApartmentResident[] = request.operation.residents.map(
          (resident) => ({ ...resident, id: `found-${resident.session_id}` }),
        );
        return {
          changes: { slots: residents.map(({ id }) => `/${id}`), residents },
        } as T;
      },
    );
    const { apartments, census, reads, advance } = world(disk, undefined, port);
    let passes = 0;
    do {
      census.request("local");
      await census.settled();
      // Still being written while the census runs.
      for (const [path, file] of disk)
        if (path.includes("/busy/")) file.mtimeMs = NOW + passes * 60 * 1000;
      advance(60 * 1000);
      passes += 1;
    } while (census.reading() && passes < 20);
    expect(passes).toBe(Math.ceil(past / CENSUS_READS_PER_PASS));
    expect(reads).toHaveLength(past);
    expect(reads.every((path) => !path.includes("/busy/"))).toBe(true);
    const residents = apartments.list().residents;
    expect(residents).toHaveLength(past);
    expect(new Set(residents.map((resident) => resident.session_id)).size).toBe(
      past,
    );
    // The oldest is listed too.
    expect(residents[0]).toMatchObject({ session_id: id(10_000 + past - 1) });
  });

  test("a host is looked through again only when due; a transcript is read once and evictions stay", async () => {
    const old = NOW - 24 * HOUR;
    const path = `/home/example/.claude/projects/alpha/${id(8)}.jsonl`;
    const gone = `/home/example/.claude/projects/alpha/${id(9)}.jsonl`;
    const disk: Disk = new Map([
      [
        path,
        {
          harness: "claude",
          text: claude(id(8), "Keep me", old),
          mtimeMs: old,
        },
      ],
      [
        gone,
        {
          harness: "claude",
          text: claude(id(9), "Evict me", old),
          mtimeMs: old,
        },
      ],
    ]);
    const { apartments, census, reads, advance } = world(disk);
    census.request("local");
    await census.settled();
    expect(reads).toHaveLength(2);
    const evicted = apartments
      .list()
      .residents.find((item) => item.session_id === id(9))!;
    await apartments.evict([evicted.id]);
    // Not due yet.
    census.request("local");
    await census.settled();
    expect(reads).toHaveLength(2);
    // Resumed outside World since: the record follows its last write.
    disk.get(path)!.mtimeMs = old + 2 * HOUR;
    advance(CENSUS_INTERVAL_MS + CENSUS_QUIET_MS);
    census.request("local");
    await census.settled();
    expect(apartments.list().residents).toMatchObject([
      { session_id: id(8), moved_out_at: old + 2 * HOUR, summary: "Keep me" },
    ]);
    // The evicted transcript is not read again either.
    expect(reads).toHaveLength(2);
  });

  test("a first census longer than one pass is reading until its last pass, not a climbing count", async () => {
    const old = NOW - 24 * HOUR;
    const disk: Disk = new Map();
    for (let n = 0; n <= CENSUS_READS_PER_PASS; n += 1)
      disk.set(`/home/example/.claude/projects/long/${id(2000 + n)}.jsonl`, {
        harness: "claude",
        text: claude(id(2000 + n), "Long history", old),
        mtimeMs: old - n,
      });
    const { apartments, census, changes, reads, advance } = world(disk);
    census.request("local");
    await census.settled();
    expect(reads).toHaveLength(CENSUS_READS_PER_PASS);
    expect(census.reading()).toBe(true);
    expect(changes).toEqual([true]);
    // The next pass is a minute later, not a full interval.
    advance(60 * 1000);
    census.request("local");
    await census.settled();
    expect(reads).toHaveLength(CENSUS_READS_PER_PASS + 1);
    expect(census.reading()).toBe(false);
    expect(changes).toEqual([true, false]);
    expect(apartments.list().residents).toHaveLength(CENSUS_READS_PER_PASS + 1);
  });

  test("a host that disconnects mid-census stops reading", async () => {
    const old = NOW - 24 * HOUR;
    const disk: Disk = new Map();
    for (let n = 0; n <= CENSUS_READS_PER_PASS; n += 1)
      disk.set(`/home/example/.claude/projects/long/${id(3000 + n)}.jsonl`, {
        harness: "claude",
        text: claude(id(3000 + n), "Long history", old),
        mtimeMs: old - n,
      });
    const { census, changes } = world(disk);
    census.request("local");
    await census.settled();
    expect(census.reading()).toBe(true);
    census.connectionStatus({ id: "local", state: "ready" });
    expect(census.reading()).toBe(true);
    census.connectionStatus({ id: "local", state: "offline" });
    expect(census.reading()).toBe(false);
    expect(changes).toEqual([true, false]);
  });

  test("a host that disconnects while its listing is in flight claims no reading", async () => {
    const old = NOW - 24 * HOUR;
    const disk: Disk = new Map();
    for (let n = 0; n <= CENSUS_READS_PER_PASS; n += 1)
      disk.set(`/home/example/.claude/projects/long/${id(4000 + n)}.jsonl`, {
        harness: "claude",
        text: claude(id(4000 + n), "Long history", old),
        mtimeMs: old - n,
      });
    const gate = Promise.withResolvers<void>();
    const listing = Promise.withResolvers<void>();
    const { census, changes, reads, advance } = world(disk, (files) => ({
      ...files,
      async listCensusFiles() {
        listing.resolve();
        await gate.promise;
        return files.listCensusFiles!();
      },
    }));
    census.request("local");
    await listing.promise;
    census.connectionStatus({ id: "local", state: "offline" });
    gate.resolve();
    await census.settled();
    expect(census.reading()).toBe(false);
    expect(changes).toEqual([]);
    expect(reads).toHaveLength(0);
    // Ready again: looked through at once, not a full interval later.
    advance(1000);
    census.request("local");
    await census.settled();
    expect(reads).toHaveLength(CENSUS_READS_PER_PASS);
    expect(census.reading()).toBe(true);
  });

  test("a host without history access, or with none, adds nobody", async () => {
    const { apartments, census } = world(new Map());
    census.request("elsewhere");
    census.request("local");
    await census.settled();
    expect(apartments.list().residents).toEqual([]);
    await census.stop();
    census.request("local");
    await census.settled();
  });
});

describe("an SSH host's histories", () => {
  test("its listing and prefixes parse back", async () => {
    const root = await mkdtemp(join(tmpdir(), "world-census-host-"));
    try {
      const claude = join(root, ".claude/projects/alpha", `${id(1)}.jsonl`);
      const codex = join(
        root,
        ".codex/sessions/2026/10/21",
        `rollout-x-${id(2)}.jsonl`,
      );
      await mkdir(dirname(claude), { recursive: true });
      await mkdir(dirname(codex), { recursive: true });
      await writeFile(claude, "abc");
      await writeFile(codex, "\n\n");
      await writeFile(join(dirname(claude), "notes.txt"), "ignored");
      const host = shTestHost({ HOME: root });
      const files = runtimeSessionFiles({ shell: host.shell, now: () => NOW });
      const listed = await files.listCensusFiles!();
      expect(
        listed.map(({ harness, path, size }) => ({ harness, path, size })),
      ).toEqual([
        { harness: "claude", path: claude, size: 3 },
        { harness: "codex", path: codex, size: 2 },
      ]);
      const read = await files.readPrefixes!(
        [claude, join(root, "missing"), codex],
        10,
      );
      expect(new TextDecoder().decode(read.get(claude))).toBe("abc");
      expect(read.has(join(root, "missing"))).toBe(false);
      expect(new TextDecoder().decode(read.get(codex))).toBe("\n\n");
      expect(host.lines.every((line) => !line.includes("\n"))).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
