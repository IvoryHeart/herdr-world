import { expect, test } from "bun:test";
import type { ConnectionClient } from "../../api";
import { workspaceFileUrl } from "../../workspaceFileUrl";
import { documentFolderClient } from "./documentFolderClient";

test("a document's Files reads and file addresses all name its folder", async () => {
  const calls: [string, Record<string, unknown> | undefined][] = [];
  const base: ConnectionClient = {
    connectionId: "alpha",
    generation: 3,
    serverRuntimeGeneration: 4,
    call: async (method, params) => {
      calls.push([method, params]);
      return null;
    },
    isCurrent: () => true,
    acceptsServerGeneration: () => true,
  };
  const client = documentFolderClient(base, "/example/scratch");
  await client.call("file.read", { workspace_id: "w1", path: "report.html" });
  await client.call("world.snapshot", { a: 1 });
  expect(calls).toEqual([
    [
      "file.read",
      {
        workspace_id: "w1",
        path: "report.html",
        document_folder: "/example/scratch",
      },
    ],
    ["world.snapshot", { a: 1 }],
  ]);
  const url = new URL(
    workspaceFileUrl(client, "w1", "style.css", { inline: true }),
    "https://world.example.invalid",
  );
  expect(url.searchParams.get("document_folder")).toBe("/example/scratch");
  expect(url.searchParams.get("path")).toBe("style.css");
  expect(url.searchParams.has("scope")).toBe(false);
  expect(client.connectionId).toBe("alpha");
  expect(client.serverRuntimeGeneration).toBe(4);
});
