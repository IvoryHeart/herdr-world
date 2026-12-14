/**
 * Every share button's own request passes World's admission and its parser
 * (openspec share-world 2.5, 2.6, 5.1). The browser's command builders are
 * run for real, so a shape World's `world.command` schema does not list
 * fails here and not only in a browser.
 */
import { expect, test } from "bun:test";
import type { DriveScope } from "../../../shared/shareDrivers";
import { shareTaskRows } from "../../../shared/shareTaskRows";
import { shareDriveCommandsOver } from "../../../web/src/world/sharing/shareDriveCommands";
import {
  me,
  other,
  published,
  task,
} from "../../../web/src/world/sharing/shareTask.fixture";
import { shareTaskCommandsOver } from "../../../web/src/world/sharing/shareTaskCommands";
import { admitVerb } from "../verbs/admission";
import { registeredVerb } from "../verbs/registry";
import type { Admission } from "../verbs/types";
import { parseShareDriverCommand } from "./drivers/commands";
import { parseShareTaskCommand } from "./tasks/commands";

const browser: Admission = {
  actor: "browser",
  authorized: () => true,
  capabilities: () => new Set(["world"]),
  preconditions: () => true,
};

/** A call that admits each request as World does, then parses it. */
function frontDoor() {
  const fields: string[] = [];
  const source = { get: () => ({}), subscribe: () => () => {} };
  const call = async (method: string, params: Record<string, unknown>) => {
    const verb = registeredVerb("rpc", method);
    if (!verb) throw new Error(`${method} is not registered`);
    admitVerb(verb, params, browser);
    const command =
      parseShareTaskCommand(params) ?? parseShareDriverCommand(params);
    if (!command) throw new Error("no share parser took the command");
    fields.push(`${command.entity.kind} ${command.field}`);
    return { id: params.id, state: "stored" };
  };
  return { fields, call, source };
}

const at = { connection_id: "box", generation: 4 };

test("every task button's request is admitted and parsed", async () => {
  const { fields, call, source } = frontDoor();
  const commands = shareTaskCommandsOver(call, source);
  const [list] = published([task("t-aaaa1111")]).hosts;
  const [row] = list ? shareTaskRows(list, me) : [];
  if (!row) throw new Error("no task row");
  const body = "Line one\n".repeat(400);
  expect(
    await commands.create(at, { title: "Fix it", body, repository: "shop" }),
  ).toBeNull();
  expect(
    await commands.create(at, { title: "Fix", body: "", repository: "shop" }),
  ).toBeNull();
  expect(await commands.offer(at, row, other)).toBeNull();
  for (const field of [
    "accept",
    "decline",
    "withdraw",
    "help",
    "remove",
  ] as const)
    expect(await commands.change(at, row, field)).toBeNull();
  expect(fields).toEqual([
    "share_tasks create",
    "share_tasks create",
    "share_task offer",
    "share_task accept",
    "share_task decline",
    "share_task withdraw",
    "share_task help",
    "share_task remove",
  ]);
});

test("every driving button's request is admitted and parsed", async () => {
  const { fields, call, source } = frontDoor();
  const commands = shareDriveCommandsOver(call, source);
  const drive = {
    at: { ...at, terminal: "term-1" },
    revision: 0,
    status: [],
    typing: false,
    reason: "",
    offers: [],
    people: [],
  };
  const scopes: DriveScope[] = ["drive:prompt", "drive:approve"];
  expect(await commands.take(drive, scopes)).toBeNull();
  expect(await commands.agree(drive, other, ["drive:prompt"])).toBeNull();
  expect(await commands.release(drive)).toBeNull();
  expect(await commands.withdraw(drive)).toBeNull();
  expect(fields).toEqual([
    "share_driver take",
    "share_driver agree",
    "share_driver release",
    "share_driver withdraw",
  ]);
});

test("a command's unknown scope, field or revision is refused before any parser", () => {
  const verb = registeredVerb("rpc", "world.command");
  if (!verb) throw new Error("world.command is not registered");
  const entity = { kind: "share_driver", ...at, terminal: "term-1" };
  const take = {
    id: "c1",
    entity,
    field: "take",
    expected: "0",
    value: { scopes: ["drive:prompt"] },
  };
  admitVerb(verb, take, browser);
  for (const change of [
    { value: { scopes: ["drive:everything"] } },
    { value: { scopes: [] } },
    { field: "renew" },
    { expected: "-1" },
  ])
    expect(() => admitVerb(verb, { ...take, ...change }, browser)).toThrow(
      "invalid parameters",
    );
});
