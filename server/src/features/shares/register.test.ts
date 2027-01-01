import { afterEach, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  ArtefactShelf,
  ShelvedArtefact,
} from "../../../../shared/agentArtefacts";
import type {
  AgentShare,
  AgentShareOperation,
} from "../../storage/agent-shares";
import { serveShare } from "./serve";
import type { AgentsPort } from "../../storage/agent-store";
import { testFeatureKernel } from "../../testing/features";
import type { CliActor } from "../../world/world-ledger";
import type { FeatureKernel, FeatureRpcHandler } from "../contract";
import { taskSummarySessionFingerprint } from "../../herdr/task-summary";
import { createShares, type SharesService } from "./register";
import { ShareRefusal, type ShareStore } from "./store";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

const DAY = 24 * 60 * 60 * 1000;

/** The session of the agent that sent a file, as Herdr reports it. */
const MAKER = {
  source: "herdr",
  agent: "claude",
  kind: "session_id",
  value: "synthetic-session-1",
};
/** Its fingerprint, as the Library stamps the maker of a send. */
const MAKER_SESSION = taskSummarySessionFingerprint(MAKER);
const HOUR = 60 * 60 * 1000;

/** The test's own upload store: World's copies, apart from any other run. */
const uploadsOf = (store: ShareStore) =>
  existsSync(store.root)
    ? readdirSync(store.root).filter((name) => name.startsWith("upload-"))
    : [];

/**
 * One local and one remote Herdr connection and one local core, with one
 * agent seated in each; a private upload store and a manual scheduler.
 */
function world(
  sent: ShelvedArtefact[] = [],
  options: {
    saved?: Map<string, AgentShare[]>;
    store?: ShareStore;
    /** The fixture clock's start; the store's own time by default. */
    startAt?: number;
    onLibraryRead?: () => void;
    /** The owner's "Files your agents send" setting (#1983). */
    nativeSends?: "wait" | "chat";
  } = {},
) {
  const work = realpathSync(mkdtempSync(join(tmpdir(), "shares-")));
  roots.push(work);
  const root = join(work, "uploads");
  mkdirSync(root, { mode: 0o700 });
  // The fixture clock starts at the store's own time, so the store's
  // retention sweep (by folder age) and the clock agree.
  let now = options.startAt ?? Math.ceil(statSync(root).mtimeMs);
  const store: ShareStore = options.store ?? {
    root,
    maxBytes: 1024 * 1024,
    retentionMs: DAY,
    now: () => now,
  };
  const saved = options.saved ?? new Map<string, AgentShare[]>();
  const seats: Record<string, string> = {
    "local:t1": "a-1",
    "remote:t1": "a-2",
    "core:c1": "a-3",
  };
  const agents = {
    list: () =>
      Object.entries(seats).map(([seat, id]) => {
        const [connection_id, terminal_id] = seat.split(":");
        return { id, seat: { connection_id, terminal_id } };
      }),
    savedShares: () => saved,
    saveShares: async (operation: AgentShareOperation) => {
      const agent =
        seats[`${operation.connection_id}:${operation.terminal_id}`] ?? null;
      if (agent !== operation.agent) return { agent: null, shares: [] };
      saved.set(agent, [...operation.shares, ...(saved.get(agent) ?? [])]);
      return { agent, shares: saved.get(agent)! };
    },
  } as unknown as AgentsPort;
  const leases: Record<string, { generation: number; current: boolean }> = {
    local: { generation: 3, current: true },
    remote: { generation: 3, current: true },
    core: { generation: 1, current: true },
  };
  const lease = (id: string, runtime: object) => ({
    generation: leases[id]!.generation,
    isCurrent: () => leases[id]!.current,
    runtime,
  });
  const connections = {
    has: (id: string) => id === "local" || id === "remote",
    list: () => [
      { id: "local", generation: leases.local!.generation },
      { id: "remote", generation: leases.remote!.generation },
    ],
    readyRuntimeLease: (id: string) =>
      id === "local"
        ? lease(id, { sshHost: () => undefined })
        : id === "remote"
          ? lease(id, { sshHost: () => "host.example.invalid" })
          : null,
  };
  const core = {
    has: (id: string) => id === "core",
    list: () => [{ id: "core", generation: leases.core!.generation }],
    readyRuntimeLease: (id: string) =>
      id === "core" ? lease(id, { local: true }) : null,
  };
  // Wakes run when the test says, at the fixture clock's time.
  const wakes: { at: number; run: () => void; cancelled: boolean }[] = [];
  let scheduled = Promise.withResolvers<void>();
  const scheduler = {
    schedule(run: () => void, delayMs: number) {
      const wake = { at: now + delayMs, run, cancelled: false };
      wakes.push(wake);
      scheduled.resolve();
      return {
        cancel: () => {
          wake.cancelled = true;
        },
      };
    },
  };
  // The host as last observed, at generation 3, with the agent in p1.
  const host = {
    connection_id: "local",
    generation: 3,
    snapshot_generation: 3,
    stale: false,
    actionable: true,
    snapshot: {
      panes: [
        {
          pane_id: "p1",
          terminal_id: "t1",
          agent: "claude",
          agent_session: MAKER,
        } as Record<string, unknown>,
      ],
      agents: [] as Record<string, unknown>[],
    },
  };
  const kernel = testFeatureKernel({
    clock: { now: () => now, monotonic: () => now },
    scheduler,
    storage: { agents } as unknown as FeatureKernel["storage"],
    connections: () => connections as never,
    core: () => core as never,
    config: { host: "127.0.0.1", port: 8787 } as FeatureKernel["config"],
    settings: {
      read: () => ({ ui: { chatNativeSends: settings.nativeSends } }),
    } as unknown as FeatureKernel["settings"],
    observations: {
      worldSnapshots: {
        snapshot: async () => ({ connections: [host] }),
      },
    } as unknown as FeatureKernel["observations"],
  });
  const settings = { nativeSends: options.nativeSends ?? "wait" };
  // The Library as World reads it: each read tells its listeners.
  const listened = new Set<(shelf: ArtefactShelf) => unknown>();
  const shelfReads: string[] = [];
  /** What each listener made of each read, so a test awaits it. */
  const handled: unknown[] = [];
  const readWaiters: { id: string; resolve: () => void }[] = [];
  const shelf = {
    list: async (connection_id = "local", connection_generation = 3) => {
      options.onLibraryRead?.();
      shelfReads.push(connection_id);
      const read: ArtefactShelf = {
        connection_id,
        connection_generation,
        observed_at: now,
        artefacts: sent.filter(
          (one) => one.made_by.connection_id === connection_id,
        ),
        truncated: false,
      };
      for (const listener of listened) handled.push(listener(read));
      for (const waiter of readWaiters.splice(0))
        if (waiter.id === connection_id) waiter.resolve();
        else readWaiters.push(waiter);
      return read;
    },
    onListed: (listener: (shelf: ArtefactShelf) => unknown) => {
      listened.add(listener);
      return () => listened.delete(listener);
    },
  };
  const instance = createShares(kernel, (() => shelf) as never, store);
  const changes: number[] = [];
  let changed = Promise.withResolvers<void>();
  instance.api.onChange(() => {
    changes.push(now);
    changed.resolve();
  });
  return {
    work,
    store,
    saved,
    seats,
    leases,
    host,
    instance,
    api: instance.api as SharesService,
    rpc: instance.rpc,
    changes,
    settings,
    shelfReads,
    sent,
    /** Settles once World has handled every shelf read so far. */
    handled: async () => {
      for (let done = 0; done < handled.length; done++) await handled[done];
    },
    library: shelf,
    /** Resolves once World has read this host's Library. */
    shelfReadOf: (id: string) => {
      if (shelfReads.includes(id)) return Promise.resolve();
      const { promise, resolve } = Promise.withResolvers<void>();
      readWaiters.push({ id, resolve });
      return promise;
    },
    later: (ms: number) => {
      now += ms;
    },
    time: () => now,
    /** The next time World schedules its store wake. */
    nextSchedule: () => {
      scheduled = Promise.withResolvers<void>();
      return scheduled.promise;
    },
    /** Runs the wakes now due; resolves on the publication they make. */
    wake: () => {
      changed = Promise.withResolvers<void>();
      const next = changed.promise;
      for (const one of wakes.splice(0))
        if (!one.cancelled && one.at <= now) one.run();
        else wakes.push(one);
      return next;
    },
  };
}

const agentActor = (
  connection_id = "local",
  connection_generation = 3,
): CliActor => ({
  label: "claude in w1:p1",
  verified: true,
  connection_id,
  connection_generation,
  pane_id: "p1",
  terminal_id: "t1",
});

const refusalOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ShareRefusal);
    return (error as Error).message;
  }
  throw new Error("expected a refusal");
};

const fetchShare = (api: Pick<SharesService, "copy">, id: string, query = "") =>
  serveShare(
    api,
    new Request(`http://world.example.invalid/api/world/shares/${id}${query}`),
    `/api/world/shares/${id}`,
  ) as Promise<Response>;

test("an agent's share is copied, published on its agent and served inline with its caption", async () => {
  const { work, api, changes } = world();
  const shot = join(work, "shot.png");
  writeFileSync(shot, "png-bytes");
  const result = await api.share(agentActor(), [shot], "Before vs after");
  expect(result.agent_id).toBe("a-1");
  expect(result.shares).toHaveLength(1);
  const [share] = result.shares;
  expect(share).toMatchObject({
    agent_id: "a-1",
    name: "shot.png",
    size: 9,
    kind: "image",
    caption: "Before vs after",
    by: "agent",
    expires_at: share!.shared_at + DAY,
  });
  expect(share!.url).toBe(
    `http://127.0.0.1:8787/api/world/shares/${share!.id}`,
  );
  expect(changes).toHaveLength(1);
  // Published without any path.
  expect(api.published()).toEqual([
    expect.objectContaining({ id: share!.id, agent_id: "a-1" }),
  ]);
  expect(JSON.stringify(api.published())).not.toContain(work);
  const response = await fetchShare(api, share!.id);
  expect(response.status).toBe(200);
  expect(await response.text()).toBe("png-bytes");
  expect(response.headers.get("content-type")).toBe("image/png");
  expect(response.headers.get("content-disposition")).toStartWith("inline");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(response.headers.get("content-security-policy")).toStartWith(
    "sandbox",
  );
  // share ls lists it with where it came from.
  expect(api.list(agentActor())).toEqual([
    expect.objectContaining({ id: share!.id, state: "shared", source: shot }),
  ]);
  expect(api.published()[0]!.state).toBe("shared");
});

test("pages are sandboxed, PDFs and readable text inline, other files downloads, and a copy past its expiry says so", async () => {
  const { work, api, later } = world();
  const paths = ["page.html", "report.pdf", "data.csv", "notes.md"].map(
    (name) => {
      const path = join(work, name);
      writeFileSync(path, name);
      return path;
    },
  );
  const tool = join(work, "tool.bin");
  writeFileSync(tool, Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0, 0, 0]));
  paths.push(tool);
  const { shares } = await api.share(agentActor(), paths, null);
  const [page, pdf, csv, notes, binary] = await Promise.all(
    shares.map((share) => fetchShare(api, share.id)),
  );
  // Readable text shows in Chat as text, Markdown rendered (#1983); a
  // file that is not text stays a download.
  expect(shares.map((share) => share.kind)).toEqual([
    "html",
    "pdf",
    "text",
    "markdown",
    "file",
  ]);
  expect(notes!.headers.get("content-type")).toBe(
    "text/markdown; charset=utf-8",
  );
  expect(notes!.headers.get("content-disposition")).toStartWith("inline");
  expect(notes!.headers.get("content-security-policy")).toStartWith("sandbox");
  expect(binary!.headers.get("content-disposition")).toStartWith("attachment");
  await notes!.body!.cancel();
  await binary!.body!.cancel();
  expect(page!.headers.get("content-security-policy")).toContain("sandbox");
  // A shared page loads nothing from anywhere: no HTTPS styles either.
  expect(page!.headers.get("content-security-policy")).toBe(
    "sandbox; default-src 'none'; style-src 'unsafe-inline' data:; img-src data:; font-src data:; media-src data:; form-action 'none'; base-uri 'none'",
  );
  expect(await page!.text()).toBe("page.html");
  expect(await pdf!.text()).toBe("report.pdf");
  expect(await csv!.text()).toBe("data.csv");
  expect(pdf!.headers.get("content-type")).toBe("application/pdf");
  expect(pdf!.headers.get("content-disposition")).toStartWith("inline");
  expect(csv!.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  expect(csv!.headers.get("content-disposition")).toStartWith("inline");
  const asked = await fetchShare(api, shares[1]!.id, "?download=1");
  expect(asked.headers.get("content-disposition")).toStartWith("attachment");
  // A body nobody reads closes its copy when it is cancelled.
  await asked.body!.cancel();
  later(DAY);
  const expired = await fetchShare(api, shares[0]!.id);
  expect(expired.status).toBe(410);
  expect(await expired.text()).toContain("expired");
  expect(api.list(agentActor())[0]!.state).toBe("expired");
  expect(api.published().map((one) => one.state)).toEqual(
    Array(5).fill("expired"),
  );
  // An unknown or malformed ID is not found; another path is not this route.
  expect((await fetchShare(api, "share-00000000000000000000")).status).toBe(
    404,
  );
  expect((await fetchShare(api, "..%2F..%2Fetc%2Fpasswd")).status).toBe(404);
  expect((await fetchShare(api, "%E0")).status).toBe(404);
  expect(
    await serveShare(api, new Request("http://w/api/other"), "/api/other"),
  ).toBe(null);
});

test("an unverified or remote caller, a terminal with no agent, a missing file, a folder and a link are refused, and nothing is published", async () => {
  const { work, api, changes } = world();
  const shot = join(work, "shot.png");
  writeFileSync(shot, "png");
  expect(
    await refusalOf(
      api.share({ ...agentActor(), verified: false }, [shot], null),
    ),
  ).toContain("could not verify");
  expect(
    await refusalOf(api.share(agentActor("remote"), [shot], null)),
  ).toContain("another computer");
  expect(
    await refusalOf(
      api.share({ ...agentActor(), terminal_id: "t9" }, [shot], null),
    ),
  ).toContain("no agent seated");
  expect(
    await refusalOf(api.share(agentActor(), [join(work, "gone.png")], null)),
  ).toContain("no such file");
  expect(await refusalOf(api.share(agentActor(), [work], null))).toContain(
    "is a folder",
  );
  const link = join(work, "link.png");
  symlinkSync(shot, link);
  // One bad file refuses the whole share.
  expect(
    await refusalOf(api.share(agentActor(), [shot, link], null)),
  ).toContain("symbolic link");
  expect(
    await refusalOf(api.share(agentActor(), [shot], "x".repeat(501))),
  ).toContain("caption");
  expect(api.published()).toEqual([]);
  expect(changes).toEqual([]);
});

test("Share to Chat copies only a file the agent's send-file call named, on this computer", async () => {
  const work = mkdtempSync(join(tmpdir(), "shares-sent-"));
  roots.push(work);
  const report = join(work, "report.md");
  writeFileSync(report, "# Report");
  const sent = {
    id: "artefact-1",
    title: "report.md",
    kind: "report",
    where: { type: "file", path: report },
    made_at: null,
    evidence: "native_send",
    caption: "The survey",
    exists: true,
    made_by: {
      connection_id: "local",
      pane_id: "p1",
      agent: "claude",
      workspace_id: null,
      session: MAKER_SESSION,
    },
    gone_maker: null,
    gone_room: null,
  } satisfies ShelvedArtefact;
  const { api, rpc, store } = world([sent]);
  const adopt = async (params: Record<string, unknown>) => {
    let reply: unknown;
    let error: string | undefined;
    await rpc["world.shares.adopt"]!({
      id: "1",
      method: "world.shares.adopt",
      params,
      sendReply: (value: { result: unknown }) => {
        reply = value.result;
      },
      sendError: (_context: string, failure: unknown) => {
        error = (failure as Error).message;
      },
    } as unknown as Parameters<FeatureRpcHandler>[0]);
    return { reply, error };
  };
  const base = {
    connection_id: "local",
    connection_generation: 3,
    pane_id: "p1",
    path: report,
    caption: "The survey",
    made_at: null,
    maker_session: MAKER_SESSION,
  };
  const other = join(work, "other.md");
  writeFileSync(other, "x");
  expect((await adopt({ ...base, path: other })).error).toContain(
    "no send-file call",
  );
  expect((await adopt({ ...base, connection_id: "remote" })).error).toContain(
    "another computer",
  );
  expect((await adopt({ ...base, connection_generation: 2 })).error).toContain(
    "changed",
  );
  // A card showing an earlier send of the file (another caption or time)
  // is refused, never served the later one.
  expect((await adopt({ ...base, caption: "An older note" })).error).toContain(
    "again since Chat showed it",
  );
  expect(
    (await adopt({ ...base, made_at: "2026-01-01T00:00:00Z" })).error,
  ).toContain("again since Chat showed it");
  // A card that names no maker, or another one, is never credited.
  expect((await adopt({ ...base, maker_session: undefined })).error).toContain(
    "can't tell which agent",
  );
  expect(
    (await adopt({ ...base, maker_session: "f".repeat(64) })).error,
  ).toContain("no send-file call");
  expect(uploadsOf(store)).toEqual([]);
  const { reply } = await adopt(base);
  expect(reply).toMatchObject({
    agent_id: "a-1",
    shares: [{ name: "report.md", by: "owner", caption: "The survey" }],
  });
  expect(api.published()).toHaveLength(1);
});

test("a stale CLI generation is refused before any file is opened", async () => {
  const { work, store, api, changes } = world();
  const shot = join(work, "shot.png");
  writeFileSync(shot, "png");
  const opened: string[] = [];
  store.paused = async (path) => {
    opened.push(path);
  };
  expect(
    await refusalOf(api.share(agentActor("local", 2), [shot], null)),
  ).toContain("changed");
  expect(await refusalOf(api.share(agentActor("core", 2), [shot], null))).toBe(
    "That agent's host or terminal changed while World checked it; nothing was shared. Try again",
  );
  // An actor without its generation is not a verified one.
  const unbound: CliActor = agentActor();
  delete unbound.connection_generation;
  expect(await refusalOf(api.share(unbound, [shot], null))).toContain(
    "could not verify",
  );
  expect(() => api.list(agentActor("local", 2))).toThrow("changed");
  expect(opened).toEqual([]);
  expect(api.published()).toEqual([]);
  expect(changes).toEqual([]);
});

test("a seat replaced during a paused copy is refused: no record and no staged copy", async () => {
  const { work, store, api, seats, changes } = world();
  const shot = join(work, "shot.png");
  writeFileSync(shot, "png");
  store.paused = async (path) => {
    // Another agent takes the terminal while World copies the file.
    if (path === shot) seats["local:t1"] = "a-9";
  };
  expect(await refusalOf(api.share(agentActor(), [shot], null))).toContain(
    "changed",
  );
  expect(api.published()).toEqual([]);
  expect(uploadsOf(store)).toEqual([]);
  expect(changes).toEqual([]);
  // The new agent's own share is its own.
  store.paused = undefined;
  expect((await api.share(agentActor(), [shot], null)).agent_id).toBe("a-9");
});

test("Share to Chat for a connection retired during the Library read is refused: no record and no staged copy", async () => {
  const report = "/synthetic/work/report.md";
  const sent = {
    id: "artefact-1",
    title: "report.md",
    kind: "report",
    where: { type: "file", path: report },
    made_at: null,
    evidence: "native_send",
    exists: true,
    made_by: {
      connection_id: "local",
      pane_id: "p1",
      agent: "claude",
      workspace_id: null,
      session: MAKER_SESSION,
    },
    gone_maker: null,
    gone_room: null,
  } satisfies ShelvedArtefact;
  const leases: { local?: { generation: number } } = {};
  const fixture = world([sent], {
    onLibraryRead: () => {
      // The host reconnects while World reads that agent's Library.
      leases.local!.generation = 4;
    },
  });
  leases.local = fixture.leases.local;
  let error: string | undefined;
  await fixture.rpc["world.shares.adopt"]!({
    id: "1",
    method: "world.shares.adopt",
    params: {
      connection_id: "local",
      connection_generation: 3,
      pane_id: "p1",
      path: report,
      caption: null,
      made_at: null,
      maker_session: MAKER_SESSION,
    },
    sendReply: () => {},
    sendError: (_context: string, failure: unknown) => {
      error = (failure as Error).message;
    },
  } as unknown as Parameters<FeatureRpcHandler>[0]);
  expect(error).toContain("changed");
  expect(fixture.api.published()).toEqual([]);
  expect(uploadsOf(fixture.store)).toEqual([]);
});

test("the route serves only the copy it opened: a linked folder or a replaced file never", async () => {
  const { work, api, store } = world();
  const shot = join(work, "shot.png");
  writeFileSync(shot, "first picture");
  const [share] = (await api.share(agentActor(), [shot], null)).shares;
  const [folder] = uploadsOf(store);
  const stored = join(store.root, folder!, "shot.png");
  // The file replaced after World admitted and opened it: the response
  // still carries the bytes World opened.
  const admitted: Pick<SharesService, "copy"> = {
    copy: async (id) => {
      const copy = await api.copy(id);
      writeFileSync(`${stored}.new`, "replaced bytes");
      renameSync(`${stored}.new`, stored);
      return copy;
    },
  };
  const first = await fetchShare(admitted, share!.id);
  expect(first.status).toBe(200);
  expect(await first.text()).toBe("first picture");
  // Now the file at that place is another one: never served.
  const replaced = await fetchShare(api, share!.id);
  expect(replaced.status).toBe(410);
  expect(await replaced.text()).not.toContain("replaced bytes");
  // The staged folder swapped for a link to a folder of the same layout.
  const elsewhere = join(work, "elsewhere");
  mkdirSync(elsewhere);
  writeFileSync(join(elsewhere, "shot.png"), "linked bytes");
  rmSync(join(store.root, folder!), { recursive: true });
  symlinkSync(elsewhere, join(store.root, folder!));
  const linked = await fetchShare(api, share!.id);
  expect(linked.status).toBe(410);
  expect(await linked.text()).not.toContain("linked bytes");
  // A HEAD answers without a body and closes the copy it opened.
  const head = await serveShare(
    api,
    new Request(`http://world.example.invalid/api/world/shares/${share!.id}`, {
      method: "HEAD",
    }),
    `/api/world/shares/${share!.id}`,
  );
  expect(head!.status).toBe(410);
});

test("a core-only World clears an expired copy with no upload or share, and again after a restart", async () => {
  const fixture = world();
  const { work, store, api, saved, instance } = fixture;
  const coreActor = { ...agentActor("core", 1), terminal_id: "c1" };
  const shot = join(work, "shot.png");
  writeFileSync(shot, "picture");
  const scheduled = fixture.nextSchedule();
  instance.listening!(8787);
  await scheduled;
  const [first] = (await api.share(coreActor, [shot], null)).shares;
  expect(uploadsOf(store)).toHaveLength(1);
  // Past the retention, World's own wake clears the copy and publishes
  // the expiry; no upload or share happened meanwhile.
  fixture.later(DAY + HOUR);
  await fixture.wake();
  expect(uploadsOf(store)).toEqual([]);
  expect(readFileSync(shot, "utf8")).toBe("picture");
  expect(api.published()[0]).toMatchObject({ id: first!.id, state: "expired" });
  expect((await fetchShare(api, first!.id)).status).toBe(410);
  // Shared again, then World stops and starts with no runtime connected.
  const [second] = (await api.share(coreActor, [shot], null)).shares;
  expect(uploadsOf(store)).toHaveLength(1);
  instance.stop!.quiesce!();
  fixture.later(DAY + HOUR);
  const restarted = world([], { saved, store, startAt: fixture.time() });
  const published = Promise.withResolvers<void>();
  restarted.api.onChange(() => published.resolve());
  restarted.instance.listening!(8787);
  await published.promise;
  expect(uploadsOf(store)).toEqual([]);
  expect(readFileSync(shot, "utf8")).toBe("picture");
  expect((await fetchShare(restarted.api, second!.id)).status).toBe(410);
});

/** Share to Chat on the fixture's one send, as the card asks for it. */
async function adoptSent(
  fixture: ReturnType<typeof world>,
  path: string,
  card: Record<string, unknown> = {},
) {
  let error: string | undefined;
  let reply: unknown;
  await fixture.rpc["world.shares.adopt"]!({
    id: "1",
    method: "world.shares.adopt",
    params: {
      connection_id: "local",
      connection_generation: 3,
      pane_id: "p1",
      path,
      caption: null,
      made_at: null,
      maker_session: MAKER_SESSION,
      ...card,
    },
    sendReply: (value: { result: unknown }) => {
      reply = value.result;
    },
    sendError: (_context: string, failure: unknown) => {
      error = (failure as Error).message;
    },
  } as unknown as Parameters<FeatureRpcHandler>[0]);
  return { error, reply };
}

const sentFile = (path: string) =>
  ({
    id: "artefact-1",
    title: "report.md",
    kind: "report",
    where: { type: "file", path },
    made_at: null,
    evidence: "native_send",
    exists: true,
    made_by: {
      connection_id: "local",
      pane_id: "p1",
      agent: "claude",
      workspace_id: null,
      session: MAKER_SESSION,
    },
    gone_maker: null,
    gone_room: null,
  }) satisfies ShelvedArtefact;

/** Another agent, in the same pane at the same generation. */
const replaceMaker = (fixture: ReturnType<typeof world>) => {
  fixture.host.snapshot.panes[0] = {
    pane_id: "p1",
    terminal_id: "t1",
    agent: "codex",
    agent_session: { ...MAKER, agent: "codex", value: "synthetic-session-2" },
  };
};

test("Share to Chat never credits a send to the agent that replaced its maker in that pane", async () => {
  const report = "/synthetic/work/report.md";
  const holder: { fixture?: ReturnType<typeof world> } = {};
  const fixture = world([sentFile(report)], {
    // The maker leaves and another agent sits down while World reads the
    // Library; the same terminal, World agent and generation remain.
    onLibraryRead: () => replaceMaker(holder.fixture!),
  });
  holder.fixture = fixture;
  expect((await adoptSent(fixture, report)).error).toContain(
    "no longer in that pane",
  );
  expect(fixture.api.published()).toEqual([]);
  expect(uploadsOf(fixture.store)).toEqual([]);
});

test("Share to Chat whose maker is replaced during the copy keeps nothing", async () => {
  const work = mkdtempSync(join(tmpdir(), "shares-sent-"));
  roots.push(work);
  const report = join(work, "report.md");
  writeFileSync(report, "# Report");
  const fixture = world([sentFile(report)]);
  fixture.store.paused = async (path) => {
    if (path === report) replaceMaker(fixture);
  };
  expect((await adoptSent(fixture, report)).error).toContain("changed");
  expect(fixture.api.published()).toEqual([]);
  expect(uploadsOf(fixture.store)).toEqual([]);
});

test("Share to Chat of a send naming a file as a folder (`abc.txt/`, `abc.txt/.`) keeps no copy or record (#1837)", async () => {
  const work = mkdtempSync(join(tmpdir(), "shares-sent-"));
  roots.push(work);
  const file = join(work, "abc.txt");
  writeFileSync(file, "secret bytes");
  for (const written of [`${file}/`, `${file}/.`]) {
    // Even a Library record holding the path as written publishes nothing.
    const fixture = world([sentFile(written)]);
    expect((await adoptSent(fixture, written)).error).toContain(
      "not an absolute file path",
    );
    // Nor does the file the path would tidy to, which was never sent.
    expect((await adoptSent(fixture, file)).error).toBeDefined();
    expect(fixture.api.published()).toEqual([]);
    expect(uploadsOf(fixture.store)).toEqual([]);
  }
});

test("Share to Chat on a stale or non-actionable observation of the host is refused", async () => {
  const work = mkdtempSync(join(tmpdir(), "shares-sent-"));
  roots.push(work);
  const report = join(work, "report.md");
  writeFileSync(report, "# Report");
  const fixture = world([sentFile(report)]);
  fixture.host.stale = true;
  expect((await adoptSent(fixture, report)).error).toContain(
    "no longer in that pane",
  );
  fixture.host.stale = false;
  fixture.host.actionable = false;
  expect((await adoptSent(fixture, report)).error).toContain(
    "no longer in that pane",
  );
  fixture.host.actionable = true;
  fixture.host.snapshot_generation = 2;
  expect((await adoptSent(fixture, report)).error).toContain(
    "no longer in that pane",
  );
  expect(uploadsOf(fixture.store)).toEqual([]);
  fixture.host.snapshot_generation = 3;
  expect((await adoptSent(fixture, report)).reply).toMatchObject({
    agent_id: "a-1",
  });
});

/** A harness's own send, as the Library records it, made just now. */
const recentSend = (
  path: string,
  madeAt: number,
  connection_id = "local",
): ShelvedArtefact => ({
  ...sentFile(path),
  id: "artefact-0123456789abcdef",
  made_at: new Date(madeAt).toISOString(),
  made_by: { ...sentFile(path).made_by, connection_id },
});

test("with Files your agents send on Show in Chat, a verified agent's send lands in Chat once, as the agent's share (#1983)", async () => {
  const work = mkdtempSync(join(tmpdir(), "shares-land-"));
  roots.push(work);
  const report = join(work, "report.md");
  writeFileSync(report, "# Report\n\nAll green.");
  const holder: { fixture?: ReturnType<typeof world> } = {};
  const fixture = world([], { nativeSends: "chat" });
  holder.fixture = fixture;
  const sent = recentSend(report, fixture.time());
  fixture.sent.push(sent);
  await fixture.library.list();
  await fixture.handled();
  const [share] = fixture.api.published();
  expect(fixture.api.published()).toHaveLength(1);
  expect(share).toMatchObject({
    agent_id: "a-1",
    name: "report.md",
    kind: "markdown",
    by: "agent",
    send: { artefact: sent.id, made_at: sent.made_at },
    state: "shared",
  });
  // Read again (another Chat, a restart of the view): still one share.
  await fixture.library.list();
  await fixture.handled();
  expect(fixture.api.published()).toHaveLength(1);
  expect(uploadsOf(fixture.store)).toHaveLength(1);
  // Share to Chat on the card it replaced is refused, never a second copy.
  const adopt = await adoptSent(fixture, report, {
    made_at: sent.made_at,
    caption: null,
  });
  expect(adopt.error).toContain("already shows this file in Chat");
  expect(uploadsOf(fixture.store)).toHaveLength(1);
});

test("a send waits for Share to Chat by default, and always when World can't verify its agent (#1983)", async () => {
  const work = mkdtempSync(join(tmpdir(), "shares-wait-"));
  roots.push(work);
  const report = join(work, "report.md");
  writeFileSync(report, "# Report");
  // The default: nothing lands.
  const waiting = world([], {});
  waiting.sent.push(recentSend(report, waiting.time()));
  await waiting.library.list();
  await waiting.handled();
  expect(waiting.api.published()).toEqual([]);
  // On Show in Chat: a send whose maker left the pane, one from another
  // computer, one with no maker session, and an old one all wait.
  const cases: [string, (fixture: ReturnType<typeof world>) => void][] = [
    ["replaced", (fixture) => replaceMaker(fixture)],
    [
      "remote",
      (fixture) => {
        fixture.sent[0] = recentSend(report, fixture.time(), "remote");
      },
    ],
    [
      "no session",
      (fixture) => {
        fixture.sent[0]!.made_by.session = null;
      },
    ],
    [
      "old",
      (fixture) => {
        fixture.sent[0] = recentSend(report, fixture.time() - 11 * 60_000);
      },
    ],
  ];
  for (const [name, change] of cases) {
    const fixture = world([], { nativeSends: "chat" });
    fixture.sent.push(recentSend(report, fixture.time()));
    change(fixture);
    await fixture.library.list(fixture.sent[0]!.made_by.connection_id);
    await fixture.handled();
    expect({ name, published: fixture.api.published() }).toEqual({
      name,
      published: [],
    });
    expect(uploadsOf(fixture.store)).toEqual([]);
  }
  // Waiting, the owner's Share to Chat still works and records the send.
  const owner = world([], {});
  const sent = recentSend(report, owner.time());
  owner.sent.push(sent);
  const adopted = await adoptSent(owner, report, {
    made_at: sent.made_at,
    caption: null,
  });
  expect(adopted.error).toBeUndefined();
  expect(owner.api.published()[0]).toMatchObject({
    by: "owner",
    send: { artefact: sent.id, made_at: sent.made_at },
  });
});

test("on Show in Chat, World reads this computer's Libraries on its own schedule, so a send lands with no Chat open (#1983)", async () => {
  const work = mkdtempSync(join(tmpdir(), "shares-tick-"));
  roots.push(work);
  const report = join(work, "report.md");
  writeFileSync(report, "notes");
  const fixture = world([], { nativeSends: "chat" });
  fixture.sent.push(recentSend(report, fixture.time()));
  const readCore = fixture.shelfReadOf("core");
  fixture.instance.listening!(8787);
  await readCore;
  await fixture.handled();
  // Local Herdr and local core; never the remote host.
  expect(fixture.shelfReads).toEqual(["local", "core"]);
  expect(fixture.api.published()).toMatchObject([
    { name: "report.md", kind: "markdown", by: "agent" },
  ]);
  fixture.instance.stop!.quiesce!();
});
