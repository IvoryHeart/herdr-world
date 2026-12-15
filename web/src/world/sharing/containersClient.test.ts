import { expect, test } from "bun:test";
import { COPY_IN_TIMEOUT_MS, containersClientOver } from "./containersClient";
import { KEY, running, wireListing } from "./sharing.fixture";

function recorder(reply: unknown) {
  const calls: [string, Record<string, unknown>][] = [];
  const waits: (number | undefined)[] = [];
  const client = containersClientOver(async (method, params, wait) => {
    calls.push([method, params]);
    waits.push(wait);
    return reply;
  });
  return { client, calls, waits };
}

test("start names the engine the dialog showed, and says the person acted", async () => {
  const { client, calls } = recorder({ container: running });
  await client.start({
    engine: "podman",
    shareId: "pair-box",
    logins: [KEY],
    limits: { memoryMb: 1024, cpus: 1.5 },
    network: "internet",
  });
  expect(calls).toEqual([
    [
      "world.containers.start",
      {
        engine: "podman",
        share_id: "pair-box",
        access: "shared-account",
        logins: [KEY],
        network: "internet",
        memory_mb: 1024,
        cpus: 1.5,
        user_action: true,
      },
    ],
  ]);
});

test("stop and remove address the container on its own engine; remove is confirmed", async () => {
  const { client, calls } = recorder({});
  await client.stop(running);
  await client.remove(running);
  expect(calls).toEqual([
    [
      "world.containers.stop",
      {
        engine: "docker",
        name: running.name,
        id: running.id,
        user_action: true,
      },
    ],
    [
      "world.containers.destroy",
      {
        engine: "docker",
        name: running.name,
        id: running.id,
        user_action: true,
        confirmed: true,
      },
    ],
  ]);
});

test("list reads the reply; a service error passes through as it is", async () => {
  expect((await recorder(wireListing()).client.list()).image.note).toBe(
    "Building downloads a base image.",
  );
  const failing = containersClientOver(async () => {
    throw new Error("Docker is not running.");
  });
  await expect(failing.list()).rejects.toThrow("Docker is not running.");
});

test("copyIn names the container on its engine, sends the items, says the person acted and waits long", async () => {
  const items = [
    { kind: "repository", path: "/home/example/app", branch: "main" },
    { kind: "file", path: "/home/example/notes.txt" },
  ] as const;
  const { client, calls, waits } = recorder({
    container: running.name,
    results: items.map((item) => ({ item, status: "copied" })),
    history_recorded: true,
  });
  const reply = await client.copyIn(running, [...items]);
  expect(calls).toEqual([
    [
      "world.containers.copy_in",
      {
        engine: "docker",
        name: running.name,
        id: running.id,
        items,
        user_action: true,
      },
    ],
  ]);
  expect(waits).toEqual([COPY_IN_TIMEOUT_MS]);
  expect(COPY_IN_TIMEOUT_MS).toBeGreaterThan(30_000);
  expect(reply.results.map((r) => r.status)).toEqual(["copied", "copied"]);
});

test("copyIn passes a service error through and refuses a reply that counts wrongly", async () => {
  const failing = containersClientOver(async () => {
    throw new Error("The container is not running.");
  });
  await expect(
    failing.copyIn(running, [{ kind: "file", path: "/home/example/a" }]),
  ).rejects.toThrow("The container is not running.");
  await expect(
    recorder({
      container: running.name,
      results: [],
      history_recorded: true,
    }).client.copyIn(running, [{ kind: "file", path: "/home/example/a" }]),
  ).rejects.toThrow(/not understood/);
});

test("a preview says the person acted and changes nothing; an apply carries the preview's values and a yes", async () => {
  const item = { kind: "file", path: "/home/example/notes.txt" } as const;
  const expected = {
    container_sha256: "a".repeat(64),
    local_sha256: "b".repeat(64),
  };
  const preview = recorder({
    container: running.name,
    preview: { item, status: "ready", expected },
  });
  const read = await preview.client.previewUpdate(running, {
    direction: "push",
    item,
  });
  expect(preview.calls).toEqual([
    [
      "world.containers.push_preview",
      {
        engine: "docker",
        name: running.name,
        id: running.id,
        item,
        user_action: true,
      },
    ],
  ]);
  expect(read.expected).toEqual(expected);
  const apply = recorder({
    container: running.name,
    result: {
      item,
      status: "done",
      destination: "/workspace/shared/notes.txt",
    },
    history_recorded: true,
  });
  await apply.client.applyUpdate(
    running,
    { direction: "push", item },
    expected,
  );
  expect(apply.calls).toEqual([
    [
      "world.containers.push",
      {
        engine: "docker",
        name: running.name,
        id: running.id,
        item,
        expected,
        user_action: true,
        confirmed: true,
      },
    ],
  ]);
  expect(apply.waits).toEqual([COPY_IN_TIMEOUT_MS]);
});

test("a pull uses the pull verbs; a service error passes through and a malformed reply is refused", async () => {
  const item = {
    kind: "file",
    name: "notes.txt",
    folder: "/home/example/in",
  } as const;
  const pulled = recorder({ preview: { item, status: "unchanged" } });
  await pulled.client.previewUpdate(running, { direction: "pull", item });
  expect(pulled.calls[0]?.[0]).toBe("world.containers.pull_preview");
  const failing = containersClientOver(async () => {
    throw new Error("The container is not running.");
  });
  await expect(
    failing.applyUpdate(
      running,
      { direction: "pull", item },
      { sha256: "c".repeat(64) },
    ),
  ).rejects.toThrow("The container is not running.");
  await expect(
    recorder({ preview: { item, status: "ready" } }).client.previewUpdate(
      running,
      {
        direction: "pull",
        item,
      },
    ),
  ).rejects.toThrow(/not understood/);
});
