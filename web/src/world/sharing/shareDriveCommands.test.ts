import { expect, test } from "bun:test";
import type { WorldShareDrivers } from "../../../../shared/shareDrivers";
import { driversOf, drivenBy, me, other } from "./shareDrive.fixture";
import { driveKey, shareDriveCommandsOver } from "./shareDriveCommands";
import type { ShareDrive } from "./shareDriveModel";
import { readPendingShareDrivers } from "./shareDriverPending";

const drive: ShareDrive = {
  at: { connection_id: "box", generation: 4, terminal: "term-1" },
  revision: 5,
  status: [],
  typing: false,
  reason: "",
  input: { prompt: null, approve: null, keys: null },
  offers: [],
  people: [],
};

/** A replica stand-in: the published value changes when a test says World published. */
function replica() {
  let shareDrivers: WorldShareDrivers | undefined = driversOf();
  const listeners = new Set<() => void>();
  return {
    get: () => ({ shareDrivers }),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish: (next: WorldShareDrivers) => {
      shareDrivers = next;
      for (const listener of [...listeners]) listener();
    },
  };
}

function recorder(reply: unknown) {
  const calls: Record<string, unknown>[] = [];
  const source = replica();
  const commands = shareDriveCommandsOver(async (method, params) => {
    expect(method).toBe("world.command");
    calls.push(params);
    if (reply instanceof Error) throw reply;
    return reply;
  }, source);
  return { commands, calls, source };
}

test("take names the container, generation and terminal, the revision shown and the scopes", async () => {
  const { commands, calls, source } = recorder({ id: "x", state: "stored" });
  const scopes = ["drive:prompt" as const];
  expect(await commands.take(drive, scopes)).toBeNull();
  source.publish(driversOf([drivenBy(me)]));
  expect(calls[0]).toMatchObject({
    entity: { kind: "share_driver", ...drive.at },
    field: "take",
    expected: "5",
    value: { scopes },
  });
});

test("agree names the person and the scopes; release and withdraw send no value", async () => {
  const { commands, calls, source } = recorder({ state: "stored" });
  await commands.agree(drive, other, ["drive:prompt", "drive:approve"]);
  await commands.release(drive);
  await commands.withdraw(drive);
  source.publish(driversOf([]));
  expect(calls.map((call) => [call.field, call.value])).toEqual([
    ["agree", { to: other, scopes: ["drive:prompt", "drive:approve"] }],
    ["release", ""],
    ["withdraw", ""],
  ]);
});

test("a refusal answers with the service's sentence and leaves nothing pending", async () => {
  const { commands } = recorder({
    state: "refused",
    detail: "Dev B is driving this terminal; one driver at a time.",
  });
  expect(await commands.take(drive, ["drive:prompt"])).toBe(
    "Dev B is driving this terminal; one driver at a time.",
  );
  expect(readPendingShareDrivers().size).toBe(0);
});

test("a failed call answers with its message and a malformed reply is not understood; neither stays pending", async () => {
  expect(
    await recorder(new Error("World is not reachable.")).commands.release(
      drive,
    ),
  ).toBe("World is not reachable.");
  expect(await recorder([]).commands.release(drive)).toContain(
    "not understood",
  );
  expect(readPendingShareDrivers().size).toBe(0);
});

test("a stored change stays pending, in words, until World publishes it", async () => {
  const { commands, source } = recorder({ state: "stored" });
  expect(await commands.take(drive, ["drive:prompt"])).toBeNull();
  expect(readPendingShareDrivers().get(driveKey(drive))).toBe("Taking…");
  source.publish(driversOf([drivenBy(me)]));
  expect(readPendingShareDrivers().size).toBe(0);
});

test("a refusal without a sentence still says it was not made", async () => {
  const { commands } = recorder({ state: "failed" });
  expect(await commands.release(drive)).toBe("World did not make the change.");
});
