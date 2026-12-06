import { expect, test } from "bun:test";
import { coreHostShell } from "../host-access/host";
import { CoreRpcError } from "../herdr-core/errors";
import { remoteMemoryFiles } from "./files";
import { createMemoryHost } from "./host";
import { MemoryService } from "./service";
import type {
  MemoryCatalog,
  MemoryRead,
  MemorySearch,
} from "../../../shared/memory";

test("a missing native write method refuses before any filesystem operation", async () => {
  let calls = 0;
  const shell = coreHostShell({
    hostMethods: () => ["file.read", "machine.exec"],
    async hostFiles() {
      calls++;
      throw new Error("must not dispatch");
    },
  });
  const host = createMemoryHost({ files: () => remoteMemoryFiles(shell) });
  await expect(
    host.execute({
      action: "create",
      user_action: true,
      source: {
        id: "s",
        shape: "file",
        path: "/project/AGENTS.md",
        kind: "instructions",
        harnesses: ["pi"],
        load: "startup-candidate",
      },
      roots: ["/project"],
      path: "AGENTS.md",
      content: "new",
    }),
  ).rejects.toMatchObject({
    code: "unavailable",
    message: expect.stringContaining("update hc"),
  });
  expect(calls).toBe(0);
});

test("a stock Windows core Library reads native text, marks unknown folders, refuses every mutation without a program", async () => {
  const methods: string[] = [];
  const shell = coreHostShell(
    {
      async hostFiles(method, params) {
        methods.push(method);
        expect(method).toBe("file.read");
        expect(typeof params.path).toBe("string");
        if (params.path !== "C:/project/AGENTS.md")
          throw new CoreRpcError("missing", -32000, "not_found");
        return {
          text: "Windows project instructions\n",
          first: 1,
          last: 1,
          lines: 1,
        };
      },
    },
    true,
  );
  const service = new MemoryService({
    now: () => 0,
    lease: () => ({
      generation: 1,
      isCurrent: () => true,
      runtime: {
        operations: {
          listWorkspaces: async () => ({
            workspaces: [{ workspace_id: "w", cwd: "C:\\project" }],
          }),
          listTerminals: async () => ({
            panes: [
              {
                pane_id: "p",
                workspace_id: "w",
                cwd: "C:\\project",
                agent: "pi",
              },
            ],
          }),
        },
        memoryHost: createMemoryHost({ files: () => remoteMemoryFiles(shell) }),
      },
    }),
  });
  const where = { connection_id: "windows", connection_generation: 1 };
  const catalog = (await service.call("list", where)) as MemoryCatalog;
  const reason =
    "Editing on this Windows host needs herdr-core's safe file operations (requested upstream)";
  expect(catalog.read_only_reason).toBe(reason);
  const source = catalog.sources.find(
    (one) => one.path === "C:/project/AGENTS.md",
  )!;
  expect(source).toBeDefined();
  expect(
    catalog.entries.find((one) => one.source_id === source.id),
  ).toMatchObject({ state: "available", metadata_known: false, stale: false });
  const params = { ...where, source_id: source.id, path: "AGENTS.md" };
  const read = (await service.call("read", params)) as MemoryRead;
  expect(read.content).toBe("Windows project instructions\n");
  expect(
    (
      (await service.call("search", {
        ...where,
        query: "Windows",
      })) as MemorySearch
    ).matches,
  ).toHaveLength(1);
  for (const action of ["create", "update", "delete"] as const)
    await expect(
      service.call(action, {
        ...params,
        user_action: true,
        confirmed: true,
        content: "change",
        revision: read.revision,
      }),
    ).rejects.toThrow(reason);
  expect(methods.length).toBeGreaterThan(0);
});
