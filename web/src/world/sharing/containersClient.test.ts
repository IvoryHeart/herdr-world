import { expect, test } from "bun:test";
import { containersClientOver } from "./containersClient";
import { KEY, listing, running } from "./sharing.fixture";

function recorder(reply: unknown) {
  const calls: [string, Record<string, unknown>][] = [];
  const client = containersClientOver(async (method, params) => {
    calls.push([method, params]);
    return reply;
  });
  return { client, calls };
}

test("start names World's chosen engine by leaving it out, and says the person acted", async () => {
  const { client, calls } = recorder({ container: running });
  await client.start({
    shareId: "pair-box",
    logins: [KEY],
    limits: { memoryMb: 1024, cpus: 1.5 },
  });
  expect(calls).toEqual([
    [
      "world.containers.start",
      {
        share_id: "pair-box",
        access: "shared-account",
        logins: [KEY],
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
      { engine: "docker", name: running.name, user_action: true },
    ],
    [
      "world.containers.destroy",
      {
        engine: "docker",
        name: running.name,
        user_action: true,
        confirmed: true,
      },
    ],
  ]);
});

test("list reads the reply; a service error passes through as it is", async () => {
  expect((await recorder(listing()).client.list()).containers).toEqual([]);
  const failing = containersClientOver(async () => {
    throw new Error("Docker is not running.");
  });
  await expect(failing.list()).rejects.toThrow("Docker is not running.");
});
