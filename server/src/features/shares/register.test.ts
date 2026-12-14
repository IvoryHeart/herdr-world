import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ShelvedArtefact } from "../../../../shared/agentArtefacts";
import type { AgentShare } from "../../storage/agent-shares";
import { serveShare } from "./serve";
import type { AgentsPort } from "../../storage/agent-store";
import { testFeatureKernel } from "../../testing/features";
import type { CliActor } from "../../world/world-ledger";
import type { FeatureKernel, FeatureRpcHandler } from "../contract";
import { feature, type SharesService } from "./register";
import { ShareRefusal } from "./store";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

const DAY = 24 * 60 * 60 * 1000;

/** One local and one remote Herdr connection, with one agent seated in each. */
function world(sent: ShelvedArtefact[] = []) {
  const work = mkdtempSync(join(tmpdir(), "shares-"));
  roots.push(work);
  let now = 1_000_000;
  const saved = new Map<string, AgentShare[]>();
  const seats: Record<string, string> = {
    "local:t1": "a-1",
    "remote:t1": "a-2",
  };
  const agents = {
    list: () =>
      Object.entries(seats).map(([seat, id]) => {
        const [connection_id, terminal_id] = seat.split(":");
        return { id, seat: { connection_id, terminal_id } };
      }),
    savedShares: () => saved,
    saveShares: async (operation: {
      connection_id: string;
      terminal_id: string;
      shares: AgentShare[];
    }) => {
      const agent =
        seats[`${operation.connection_id}:${operation.terminal_id}`] ?? null;
      if (!agent) return { agent: null, shares: [] };
      saved.set(agent, [...operation.shares, ...(saved.get(agent) ?? [])]);
      return { agent, shares: saved.get(agent)! };
    },
  } as unknown as AgentsPort;
  const lease = (sshHost?: string) => ({
    generation: 3,
    isCurrent: () => true,
    runtime: { sshHost: () => sshHost },
  });
  const connections = {
    has: (id: string) => id === "local" || id === "remote",
    readyRuntimeLease: (id: string) =>
      id === "local"
        ? lease()
        : id === "remote"
          ? lease("host.example.invalid")
          : null,
  };
  const kernel = testFeatureKernel({
    clock: { now: () => now, monotonic: () => now },
    storage: { agents } as unknown as FeatureKernel["storage"],
    connections: () => connections as never,
    core: () => ({ has: () => false }) as never,
    config: { host: "127.0.0.1", port: 8787 } as FeatureKernel["config"],
    observations: {
      worldSnapshots: {
        snapshot: async () => ({
          connections: [
            {
              connection_id: "local",
              snapshot: { panes: [{ pane_id: "p1", terminal_id: "t1" }] },
            },
          ],
        }),
      },
    } as unknown as FeatureKernel["observations"],
  });
  const shelf = {
    list: async () => ({ artefacts: sent }),
  };
  const instance = feature.create(kernel, (() => shelf) as never);
  const changes: number[] = [];
  instance.api.onChange(() => changes.push(now));
  return {
    work,
    api: instance.api as SharesService,
    rpc: instance.rpc,
    changes,
    later: (ms: number) => {
      now += ms;
    },
  };
}

const agentActor = (connection_id = "local"): CliActor => ({
  label: "claude in w1:p1",
  verified: true,
  connection_id,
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

const fetchShare = (api: SharesService, id: string, query = "") =>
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
});

test("pages are sandboxed, PDFs inline, other files downloads, and a copy past its expiry says so", async () => {
  const { work, api, later } = world();
  const paths = ["page.html", "report.pdf", "data.csv"].map((name) => {
    const path = join(work, name);
    writeFileSync(path, name);
    return path;
  });
  const { shares } = await api.share(agentActor(), paths, null);
  const [page, pdf, csv] = await Promise.all(
    shares.map((share) => fetchShare(api, share.id)),
  );
  expect(page!.headers.get("content-security-policy")).toContain("sandbox");
  expect(page!.headers.get("content-security-policy")).toContain(
    "default-src 'none'",
  );
  expect(pdf!.headers.get("content-type")).toBe("application/pdf");
  expect(pdf!.headers.get("content-disposition")).toStartWith("inline");
  expect(csv!.headers.get("content-disposition")).toStartWith("attachment");
  const asked = await fetchShare(api, shares[1]!.id, "?download=1");
  expect(asked.headers.get("content-disposition")).toStartWith("attachment");
  later(DAY);
  const expired = await fetchShare(api, shares[0]!.id);
  expect(expired.status).toBe(410);
  expect(await expired.text()).toContain("expired");
  expect(api.list(agentActor())[0]!.state).toBe("expired");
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
      session: null,
    },
    gone_maker: null,
    gone_room: null,
  } satisfies ShelvedArtefact;
  const { api, rpc } = world([sent]);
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
  const { reply } = await adopt(base);
  expect(reply).toMatchObject({
    agent_id: "a-1",
    shares: [{ name: "report.md", by: "owner", caption: "The survey" }],
  });
  expect(api.published()).toHaveLength(1);
});
