import { describe, expect, test } from "bun:test";
import type { FileSearchResponse } from "../types";
import type { ConnectionClient } from "../api";
import {
  CODE_SEARCH_LIMITS,
  CodeSearchSkipped,
  type CodeSearchTarget,
  codeSearchTargets,
  type FileSearchCall,
  searchCode,
  serviceFileSearch,
} from "./worldCodeSearch";
import { codeProjectKey } from "./code/codeProjects";
import type {
  WorldLeafObject,
  WorldObject,
  WorldSpaceObject,
} from "./worldObject";

const space = (
  id: string,
  connectionId: string,
  cwd: string,
  extra: Partial<WorldSpaceObject> = {},
) =>
  ({
    id,
    kind: "space",
    connectionId,
    generation: 3,
    hostLabel: connectionId === "local" ? "This computer" : "devbox",
    label: id,
    stale: false,
    children: [],
    capabilities: { files: true },
    workspace: { workspace_id: `w-${id}`, cwd },
    ...extra,
  }) as unknown as WorldSpaceObject;

const agent = (
  id: string,
  room: WorldSpaceObject,
  cwd: string,
  extra: Partial<WorldLeafObject> = {},
) =>
  ({
    id,
    kind: "agent",
    nativeId: `p-${id}`,
    parentId: room.id,
    connectionId: room.connectionId,
    generation: 3,
    hostLabel: room.hostLabel,
    name: id,
    stale: false,
    workspaceId: room.workspace.workspace_id,
    agentSessionFingerprint: `fp-${id}`,
    pane: { pane_id: `p-${id}`, cwd, terminal_id: `t-${id}` },
    ...extra,
  }) as unknown as WorldLeafObject;

const world = (spaces: WorldSpaceObject[], leaves: WorldLeafObject[] = []) =>
  ({
    spaces,
    leaves,
    nodeById: new Map<string, unknown>(
      [...spaces, ...leaves].map((node) => [node.id, node]),
    ),
  }) as unknown as WorldObject;

const target = (
  name: string,
  extra: Partial<CodeSearchTarget> = {},
): CodeSearchTarget => ({
  key: name,
  connectionId: "local",
  generation: 3,
  workspaceId: `w-${name}`,
  label: name,
  hostLabel: "This computer",
  front: false,
  ...extra,
});

const response = (
  results: FileSearchResponse["results"],
  truncated = false,
): FileSearchResponse => ({
  workspace_id: "w",
  root: "/srv/example/",
  results,
  truncated,
});

/** A host answering the same finds for every project; `cut` cuts its file list. */
const answering =
  (
    files: FileSearchResponse["results"],
    lines: FileSearchResponse["results"],
    cut = false,
  ): FileSearchCall =>
  async (_target, mode) =>
    mode === "files" ? response(files, cut) : response(lines);

describe("codeSearchTargets", () => {
  const spaces = [
    space("api", "local", "/srv/example/api"),
    space("web", "remote", "/srv/example/web"),
  ];

  test("the room in front is searched alone", () => {
    const targets = codeSearchTargets(world(spaces), {
      connectionId: "remote",
      workspaceId: "w-web",
    });
    expect(targets).toEqual([
      expect.objectContaining({
        connectionId: "remote",
        workspaceId: "w-web",
        generation: 3,
        front: true,
      }),
    ]);
  });

  test("with nothing in front, every shown project is searched and none is in front", () => {
    const targets = codeSearchTargets(world(spaces), null);
    expect(
      targets.map((entry) => [entry.workspaceId, entry.front]).sort(),
    ).toEqual([
      ["w-api", false],
      ["w-web", false],
    ]);
  });

  test("a connection narrows the projects to its own", () => {
    const targets = codeSearchTargets(world(spaces), null, {
      connectionId: "remote",
    });
    expect(targets.map((entry) => entry.workspaceId)).toEqual(["w-web"]);
  });

  test("an offline host and a room without files are kept with the reason", () => {
    const targets = codeSearchTargets(
      world([
        space("api", "local", "/srv/example/api", {
          capabilities: { files: false },
        } as Partial<WorldSpaceObject>),
        space("web", "remote", "/srv/example/web", { stale: true }),
      ]),
      null,
    );
    expect(targets.map((entry) => entry.unavailable).sort()).toEqual([
      "api on This computer has no files to search.",
      "devbox is offline; web was not searched.",
    ]);
  });
});

describe("codeSearchTargets with an agent in its own worktree", () => {
  const api = space("api", "local", "/srv/example/api");
  const feature = agent("feature", api, "/srv/example/feature");
  const shown = world([api], [feature]);
  const featureKey = codeProjectKey("local", "/srv/example/feature");

  test("unscoped, the agent's worktree is searched beside its room's checkout", () => {
    const targets = codeSearchTargets(shown, null);
    expect(targets).toEqual([
      expect.objectContaining({ workspaceId: "w-api", front: false }),
      expect.objectContaining({
        key: featureKey,
        label: "feature",
        workspaceId: "w-api",
        front: false,
        agent: {
          paneId: "p-feature",
          terminalId: "t-feature",
          sessionFingerprint: "fp-feature",
          name: "feature",
          roomFallback: false,
        },
      }),
    ]);
    expect(targets[0]!.agent).toBeUndefined();
  });

  test("Code showing the agent's project searches its worktree alone", () => {
    expect(codeSearchTargets(shown, { projectKey: featureKey })).toEqual([
      expect.objectContaining({
        key: featureKey,
        front: true,
        agent: expect.objectContaining({ paneId: "p-feature" }),
      }),
    ]);
  });

  test("the open agent is searched in its own worktree, not its room's checkout", () => {
    expect(
      codeSearchTargets(shown, {
        connectionId: "local",
        workspaceId: "w-api",
        paneId: "p-feature",
      }),
    ).toEqual([
      expect.objectContaining({
        key: featureKey,
        front: true,
        agent: expect.objectContaining({
          paneId: "p-feature",
          roomFallback: false,
        }),
      }),
    ]);
  });

  test("an agent working in its room's checkout falls back to the room", () => {
    const inRoom = agent("helper", api, "/srv/example/api/src");
    const [target] = codeSearchTargets(world([api], [inRoom]), {
      connectionId: "local",
      workspaceId: "w-api",
      paneId: "p-helper",
    });
    expect(target).toMatchObject({
      key: codeProjectKey("local", "/srv/example/api"),
      agent: { paneId: "p-helper", roomFallback: true },
    });
  });

  test("a selected terminal's pane searches its room", () => {
    expect(
      codeSearchTargets(shown, {
        connectionId: "local",
        workspaceId: "w-api",
        paneId: "p-shell",
      }),
    ).toEqual([expect.objectContaining({ workspaceId: "w-api", front: true })]);
  });

  test("an offline agent is kept with the reason", () => {
    const [, target] = codeSearchTargets(
      world(
        [api],
        [agent("feature", api, "/srv/example/feature", { stale: true })],
      ),
      null,
    );
    expect(target!.unavailable).toBe(
      "This computer is offline; feature was not searched.",
    );
  });

  test("Spaces searches rooms only", () => {
    expect(
      codeSearchTargets(shown, null, { roomsOnly: true }).map(
        (entry) => entry.workspaceId + (entry.agent ? "+agent" : ""),
      ),
    ).toEqual(["w-api"]);
  });
});

describe("serviceFileSearch", () => {
  type Call = { method: string; params: Record<string, unknown> };
  const client = (calls: Call[], observation: unknown): ConnectionClient =>
    ({
      call: async (method: string, params: Record<string, unknown>) => {
        calls.push({ method, params });
        if (method === "agent_worktree.get") return observation;
        return response([{ path: "src/cart.ts" }]);
      },
    }) as unknown as ConnectionClient;
  const agentTarget = (roomFallback: boolean) =>
    target("feature", {
      workspaceId: "w-api",
      agent: {
        paneId: "p-feature",
        terminalId: "t-feature",
        sessionFingerprint: "fp-feature",
        name: "feature",
        roomFallback,
      },
    });
  const subject = {
    connectionId: "local",
    generation: 3,
    paneId: "p-feature",
    terminalId: "t-feature",
    sessionFingerprint: "fp-feature",
  };
  const resolved = {
    subject,
    revision: "r1",
    state: "resolved",
    selectedCandidateId: "c1",
    candidates: [{ candidateId: "c1" }],
  };

  test("a room is searched in its checkout", async () => {
    const calls: Call[] = [];
    await serviceFileSearch(() => client(calls, null))(
      target("api"),
      "files",
      "cart",
    );
    expect(calls).toEqual([
      {
        method: "file.search",
        params: {
          workspace_id: "w-api",
          query: "cart",
          mode: "files",
          show_hidden: false,
        },
      },
    ]);
  });

  test("an agent is searched in its selected worktree, read once per search", async () => {
    const calls: Call[] = [];
    const search = serviceFileSearch(() => client(calls, resolved));
    await Promise.all([
      search(agentTarget(false), "files", "cart"),
      search(agentTarget(false), "content", "cart"),
    ]);
    expect(
      calls.filter((call) => call.method === "agent_worktree.get"),
    ).toEqual([
      {
        method: "agent_worktree.get",
        params: { subject, refresh: false },
      },
    ]);
    const searches = calls.filter((call) => call.method === "file.search");
    expect(searches.map((call) => call.params.mode).sort()).toEqual([
      "content",
      "files",
    ]);
    for (const call of searches)
      expect(call.params).toMatchObject({
        workspace_id: "w-api",
        agent_worktree: { subject, revision: "r1", candidateId: "c1" },
      });
  });

  test("an unread worktree outside the room is said, not replaced by the room", async () => {
    const calls: Call[] = [];
    const found = await searchCode(
      [agentTarget(false)],
      "cart",
      serviceFileSearch(() =>
        client(calls, { ...resolved, state: "unavailable" }),
      ),
    );
    expect(calls.map((call) => call.method)).toEqual(["agent_worktree.get"]);
    expect(found.notes).toEqual([
      "feature's worktree couldn't be read; feature was not searched.",
    ]);
  });

  test("an unread worktree inside the room searches the room", async () => {
    const calls: Call[] = [];
    await serviceFileSearch(() => client(calls, null))(
      agentTarget(true),
      "files",
      "cart",
    );
    expect(calls.at(-1)!.params.agent_worktree).toBeUndefined();
    expect(calls.at(-1)!.method).toBe("file.search");
  });

  test("an unread worktree that another room covers is said, not replaced by its own room", async () => {
    const api = space("api", "local", "/srv/example/api");
    const featureRoom = space("feature", "local", "/srv/example/feature");
    const builder = agent("builder", api, "/srv/example/feature/src");
    const targets = codeSearchTargets(world([api, featureRoom], [builder]), {
      connectionId: "local",
      workspaceId: "w-api",
      paneId: "p-builder",
    });
    expect(targets).toEqual([
      expect.objectContaining({
        workspaceId: "w-api",
        agent: expect.objectContaining({
          paneId: "p-builder",
          roomFallback: false,
        }),
      }),
    ]);
    const calls: Call[] = [];
    const found = await searchCode(
      targets,
      "cart",
      serviceFileSearch(() => client(calls, null)),
    );
    expect(calls.map((call) => call.method)).toEqual(["agent_worktree.get"]);
    expect(found).toEqual({
      files: [],
      content: [],
      notes: ["builder's worktree couldn't be read; api was not searched."],
    });
  });

  test("an agent reporting no folder is not replaced by its room", () => {
    const api = space("api", "local", "/srv/example/api");
    const [target] = codeSearchTargets(
      world([api], [agent("quiet", api, "")]),
      { connectionId: "local", workspaceId: "w-api", paneId: "p-quiet" },
    );
    expect(target!.agent).toMatchObject({ roomFallback: false });
  });

  test("a skipped target is not said to be unanswered", async () => {
    const found = await searchCode([target("api")], "cart", async () => {
      throw new CodeSearchSkipped("api was skipped.");
    });
    expect(found.notes).toEqual(["api was skipped."]);
  });
});

describe("searchCode", () => {
  test("no matches gives no rows and no notes", async () => {
    const found = await searchCode(
      [target("api", { front: true })],
      "zzqx",
      answering([], []),
    );
    expect(found).toEqual({ files: [], content: [], notes: [] });
  });

  test("finds files and lines, labelled with project and host when not in front", async () => {
    const opened: unknown[] = [];
    const found = await searchCode(
      [target("api")],
      "cart",
      answering(
        [{ path: "src/cart.ts" }],
        [
          {
            path: "src/cart.ts",
            line: 12,
            snippet: "export function cart() {",
          },
        ],
      ),
      (entry, path, line) => opened.push([entry.workspaceId, path, line]),
    );
    expect(found.files).toEqual([
      expect.objectContaining({
        path: "src/cart.ts",
        file: "/srv/example/src/cart.ts",
        where: "api · This computer",
        workspaceId: "w-api",
      }),
    ]);
    expect(found.content[0]).toMatchObject({
      path: "src/cart.ts",
      line: 12,
      snippet: "export function cart() {",
    });
    found.content[0]!.open!();
    found.files[0]!.open!();
    expect(opened).toEqual([
      ["w-api", "/srv/example/src/cart.ts", 12],
      ["w-api", "/srv/example/src/cart.ts", undefined],
    ]);
  });

  test("a project in front has no project label on its rows", async () => {
    const found = await searchCode(
      [target("api", { front: true })],
      "cart",
      answering([{ path: "src/cart.ts" }], []),
    );
    expect(found.files[0]!.where).toBeUndefined();
  });

  test("an offline host is not asked, and the search says so", async () => {
    const asked: string[] = [];
    const found = await searchCode(
      [
        target("api"),
        target("web", {
          connectionId: "remote",
          hostLabel: "devbox",
          unavailable: "devbox is offline; web was not searched.",
        }),
      ],
      "cart",
      async (entry, mode) => {
        asked.push(`${entry.workspaceId}:${mode}`);
        return response([]);
      },
    );
    expect(asked.sort()).toEqual(["w-api:content", "w-api:files"]);
    expect(found.notes).toEqual(["devbox is offline; web was not searched."]);
  });

  test("a host that doesn't answer is said, and the others' finds stay", async () => {
    const found = await searchCode(
      [
        target("api"),
        target("web", { connectionId: "remote", hostLabel: "devbox" }),
      ],
      "cart",
      async (entry, mode) => {
        if (entry.connectionId === "remote") throw new Error("timed out");
        return response(mode === "files" ? [{ path: "src/cart.ts" }] : []);
      },
    );
    expect(found.files.map((hit) => hit.workspaceId)).toEqual(["w-api"]);
    expect(found.notes).toEqual([
      "devbox didn't answer; web was not fully searched.",
    ]);
  });

  test("a cut list keeps the first rows and says how many there were", async () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        path: `src/file${index}.ts`,
        line: index + 1,
        snippet: "cart",
      }));
    const found = await searchCode(
      [target("api", { front: true })],
      "cart",
      answering(many(8), many(14)),
    );
    expect(found.files).toHaveLength(CODE_SEARCH_LIMITS.files);
    expect(found.content).toHaveLength(CODE_SEARCH_LIMITS.lines);
    expect(found.files[0]!.path).toBe("src/file0.ts");
    expect(found.notes).toEqual([
      "Showing 6 of 8 files. Type more to narrow.",
      "Showing 10 of 14 lines. Type more to narrow.",
    ]);
  });

  test("a list the host cut is said even when it fits", async () => {
    const found = await searchCode(
      [target("api", { front: true })],
      "cart",
      answering([{ path: "src/cart.ts" }], [], true),
    );
    expect(found.notes).toEqual([
      "Showing 1 of 1+ files. Type more to narrow.",
    ]);
  });

  test("too many projects: the first ones are asked and the rest are said", async () => {
    const asked = new Set<string>();
    const targets = Array.from({ length: 7 }, (_, index) =>
      target(`p${index}`),
    );
    const found = await searchCode(targets, "cart", async (entry) => {
      asked.add(entry.workspaceId);
      return response([]);
    });
    expect(asked.size).toBe(CODE_SEARCH_LIMITS.projects);
    expect(found.notes).toEqual([
      "Searched 5 of 7 projects. Select a room to search its project.",
    ]);
  });
});
