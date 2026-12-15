import { afterEach, expect, test } from "bun:test";
import { CoreLaunchFileUncertain, keepCoreLaunchFile } from "./launch-file";
import { createCoreRoom, launchCore } from "./operations";
import { coreWorld } from "./testing/core-world";

/**
 * A run's launch file that could not be handed over: the terminal is ended,
 * and when core confirms neither the hand-over nor the end, the start is
 * uncertain and names the terminal that may still run (openspec
 * share-world, task 2.6), so a task's claim is never given back early.
 */

const FILE = { name: "launch.json", content: "{}" };

function client(kill: () => Promise<void>) {
  const killed: string[] = [];
  return {
    killed,
    put: async () => {
      throw new Error("put lost");
    },
    sendText: async () => {},
    kill: async (address: string) => {
      killed.push(address);
      await kill();
    },
  };
}

test("a confirmed end after a lost hand-over is a plain failure", async () => {
  const fake = client(async () => {});
  const error = await keepCoreLaunchFile(fake as never, "c:1", FILE).catch(
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(Error);
  expect(error).not.toBeInstanceOf(CoreLaunchFileUncertain);
  expect((error as Error).message).toContain("so the agent was ended");
  expect(fake.killed).toEqual(["c:1"]);
});

test("a lost hand-over and a lost end are uncertain, never a failure", async () => {
  const fake = client(async () => {
    throw new Error("kill reply lost");
  });
  const error = await keepCoreLaunchFile(fake as never, "c:1", FILE).catch(
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(CoreLaunchFileUncertain);
  expect((error as Error).message).toContain("did not confirm the agent ended");
});

const worlds: Awaited<ReturnType<typeof coreWorld>>[] = [];
afterEach(async () => {
  for (const w of worlds.splice(0)) await w.dispose();
});

test("launchCore reports a created terminal with lost prompt and kill confirmation as uncertain", async () => {
  const w = await coreWorld();
  worlds.push(w);
  await w.connect();
  const room = await createCoreRoom(
    w.lease(),
    w.topology,
    "Task",
    "/srv/example/task",
  );
  const runtime = w.lease().runtime;
  runtime.launchFile = async () => {
    throw new CoreLaunchFileUncertain(
      "herdr-core could not hand it its launch file, and did not confirm the agent ended: lost",
    );
  };
  const outcome = await launchCore(
    w.lease(),
    {
      workspaceId: room.workspace_id,
      kind: "claude",
      label: "Run",
      text: "",
      program: { argv: ["/bin/true"], env: {}, file: FILE },
    },
    { topology: w.topology, resolveExecutable: async () => "/bin/true" },
  );
  expect(outcome.status).toBe("uncertain");
  expect("terminal_id" in outcome).toBe(false);
  const held = "held_terminal" in outcome ? outcome.held_terminal : undefined;
  expect(typeof held).toBe("string");
  expect(
    w.fake.calls.some((call) => call.method === "terminal.run"),
  ).toBeTrue();
});
