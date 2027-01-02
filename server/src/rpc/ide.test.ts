import { expect, test } from "bun:test";
import type { IdeOpenResult } from "../ide/service";
import type { BridgeRpcContext } from "./context";
import { handleIdeRpc } from "./ide";

const FOLDER = "/srv/example/private-project";
const TOKEN = "example-token-never-logged";

async function openThrough(result: IdeOpenResult) {
  const lines: { message: string; fields?: Record<string, unknown> }[] = [];
  let reply: unknown;
  await handleIdeRpc({
    method: "world.ide.open",
    params: {
      provider: "vscode",
      connectionId: "local",
      generation: 1,
      folder: FOLDER,
    },
    id: "open-1",
    requestIsCurrent: () => true,
    services: {
      ide: { open: async () => result },
      logger: {
        info: (message: string, fields?: Record<string, unknown>) =>
          lines.push({ message, fields }),
      },
    },
    sendReply: (value: { result: unknown }) => {
      reply = value.result;
      return true;
    },
    sendError: (_method: string, error: unknown) => {
      throw error;
    },
  } as unknown as BridgeRpcContext);
  return { lines, reply };
}

const instance = {
  id: "a1b2c3d4e5f6a7b8",
  provider: "vscode",
  connectionId: "local",
  generation: 1,
  hostLabel: "this computer",
  folder: FOLDER,
  state: "starting",
  url: "/ide/a1b2c3d4e5f6a7b8/",
  startedAt: "2026-12-05T10:00:00.000Z",
} as const;

test("an open logs whether it started or attached, and the server, at info", async () => {
  const started = await openThrough({ ok: true, instance, opened: "started" });
  expect(started.lines).toEqual([
    {
      message: "IDE open",
      fields: {
        outcome: "started",
        server: "a1b2c3d4e5f6a7b8",
        state: "starting",
      },
    },
  ]);
  expect((started.reply as { ok: boolean }).ok).toBe(true);
  const attached = await openThrough({
    ok: true,
    instance: { ...instance, state: "ready" },
    opened: "attached",
  });
  expect(attached.lines[0]?.fields).toEqual({
    outcome: "attached",
    server: "a1b2c3d4e5f6a7b8",
    state: "ready",
  });
});

test("a refused open logs its refusal code and never the folder or a token", async () => {
  const { lines, reply } = await openThrough({
    ok: false,
    refusal: {
      code: "folder",
      message: `The project folder ${FOLDER} doesn't exist (${TOKEN}).`,
    },
  });
  expect(lines).toEqual([
    { message: "IDE open", fields: { outcome: "refused", refusal: "folder" } },
  ]);
  expect(JSON.stringify(lines)).not.toContain(FOLDER);
  expect(JSON.stringify(lines)).not.toContain(TOKEN);
  expect((reply as { ok: boolean }).ok).toBe(false);
});

test("Open in Code logs how it went, never the path, the page mark or the host", async () => {
  const PATH = "/srv/example/private-project/src/secret-name.ts";
  const PAGE = "page-cccccccccccccccc";
  const lines: { message: string; fields?: Record<string, unknown> }[] = [];
  const replies: unknown[] = [];
  const results = [
    { ok: true },
    { ok: false, refusal: { code: "stale", message: `stale ${PATH}` } },
  ];
  const seen: unknown[] = [];
  for (const result of results)
    await handleIdeRpc({
      method: "world.ide.reveal",
      params: {
        instanceId: "a1b2c3d4e5f6a7b8",
        connectionId: "local",
        generation: 1,
        page: PAGE,
        path: PATH,
        line: 3,
      },
      id: "reveal-1",
      requestIsCurrent: () => true,
      services: {
        ide: {
          reveal: async (request: unknown) => {
            seen.push(request);
            return result;
          },
        },
        logger: {
          info: (message: string, fields?: Record<string, unknown>) =>
            lines.push({ message, fields }),
        },
      },
      sendReply: (value: { result: unknown }) => {
        replies.push(value.result);
        return true;
      },
      sendError: (_method: string, error: unknown) => {
        throw error;
      },
    } as unknown as BridgeRpcContext);
  expect(seen[0]).toEqual({
    instanceId: "a1b2c3d4e5f6a7b8",
    connectionId: "local",
    generation: 1,
    page: PAGE,
    path: PATH,
    line: 3,
  });
  expect(replies).toEqual(results);
  expect(lines).toEqual([
    {
      message: "IDE reveal",
      fields: { outcome: "opened", server: "a1b2c3d4e5f6a7b8" },
    },
    { message: "IDE reveal", fields: { outcome: "refused", refusal: "stale" } },
  ]);
  expect(JSON.stringify(lines)).not.toContain(PATH);
  expect(JSON.stringify(lines)).not.toContain(PAGE);
});
