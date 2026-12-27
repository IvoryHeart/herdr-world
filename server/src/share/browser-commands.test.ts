/**
 * Every share button's own request passes World's admission and its parser
 * (openspec share-world 2.5, 2.6, 5.1). The browser's command builders are
 * run for real, so a shape World's `world.command` schema does not list
 * fails here and not only in a browser.
 */
import { expect, test } from "bun:test";
import type { DriveScope } from "../../../shared/shareDrivers";
import { shareTaskRows } from "../../../shared/shareTaskRows";
import { installDirectNet } from "../../../web/src/world/sharing/directNetCommands";
import { shareDriveCommandsOver } from "../../../web/src/world/sharing/shareDriveCommands";
import { INVITE } from "../../../web/src/world/sharing/shareGrant.fixture";
import { shareGrantCommandsOver } from "../../../web/src/world/sharing/shareGrantCommands";
import { shareRunCommandsOver } from "../../../web/src/world/sharing/shareRunCommands";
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
import { parseShareCommand } from "./grants/command";
import { parseShareNetCommand } from "./net/commands";
import { parseShareTaskCommand } from "./tasks/commands";

const browser: Admission = {
  actor: "browser",
  authorized: () => true,
  capabilities: () => new Set(["world"]),
  preconditions: () => true,
};

/** What World's parser makes of a `world.command`, as one line; null if none took it. */
function parsed(params: Record<string, unknown>): string | null {
  const share = parseShareCommand(params);
  if (share) return `shares ${share.field}`;
  const net = parseShareNetCommand(params);
  if (net) return `share_net ${net.field}`;
  const command =
    parseShareTaskCommand(params) ?? parseShareDriverCommand(params);
  return command ? `${command.entity.kind} ${command.field}` : null;
}

/**
 * A call that admits each request as World does, then parses it. A
 * `world.command` must be taken by one of the share parsers; any other verb
 * is only admitted, and answers with `reply`.
 */
function frontDoor(reply: Record<string, unknown> = {}) {
  const fields: string[] = [];
  const sent: Record<string, unknown>[] = [];
  const source = { get: () => ({}), subscribe: () => () => {} };
  const call = async (method: string, params: Record<string, unknown>) => {
    const verb = registeredVerb("rpc", method);
    if (!verb) throw new Error(`${method} is not registered`);
    admitVerb(verb, params, browser);
    sent.push(params);
    if (method !== "world.command") {
      fields.push(method);
      return reply;
    }
    const line = parsed(params);
    if (!line) throw new Error("no share parser took the command");
    fields.push(line);
    return { id: params.id, state: "stored" };
  };
  return { fields, sent, call, source };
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
    input: { prompt: null, approve: null, keys: null },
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

test("every people button's request is admitted and parsed", async () => {
  const { fields, call, source } = frontDoor();
  const commands = shareGrantCommandsOver(call, source);
  const share = { uid: `s-${"a".repeat(26)}`, revision: 3 };
  const reply = (sent: Awaited<ReturnType<typeof commands.invite>>) =>
    "reply" in sent ? sent.reply.state : sent.why;
  expect(
    reply(
      await commands.invite(
        {
          connection_id: "box",
          generation: 1,
          container_id: "c-1",
          label: "box",
          network: "none",
        },
        ["ask"],
        "none",
      ),
    ),
  ).toBe("stored");
  expect(reply(await commands.accept(INVITE))).toBe("stored");
  // A pasted link with spaces around it, as copied from a message.
  expect(reply(await commands.accept(` ${INVITE}\n`))).toBe("stored");
  expect(reply(await commands.inviteAgain(share))).toBe("stored");
  expect(reply(await commands.answer(share, true))).toBe("stored");
  expect(reply(await commands.answer(share, false))).toBe("stored");
  expect(reply(await commands.scopes(share, ["join"]))).toBe("stored");
  expect(reply(await commands.network(share, "internet"))).toBe("stored");
  expect(reply(await commands.leave(share))).toBe("stored");
  expect(reply(await commands.revoke(share, { container: "archive" }))).toBe(
    "stored",
  );
  expect(reply(await commands.revoke(share, { container: "destroy" }))).toBe(
    "stored",
  );
  expect(fields).toEqual([
    "shares create",
    "shares accept",
    "shares accept",
    "shares invite_again",
    "shares allow",
    "shares deny",
    "shares scopes",
    "shares network",
    "shares leave",
    "shares revoke",
    "shares revoke",
  ]);
});

test("the run button's launch is admitted with its task and help", async () => {
  const { fields, sent, call, source } = frontDoor({
    status: "started",
    terminal_id: "term-3",
  });
  const commands = shareRunCommandsOver(call, source);
  const request = {
    workspaceId: "room-1",
    kind: "claude",
    label: "Fix it",
    prompt: "Fix it",
    help: false,
  };
  for (const help of [false, true])
    expect(
      await commands.start(at, { id: "t-aaaa1111" }, { ...request, help }),
    ).toEqual({ outcome: { status: "started", terminalId: "term-3" } });
  expect(fields).toEqual(["world.launch", "world.launch"]);
  expect(sent).toMatchObject([
    { share_task: "t-aaaa1111", help: false, connection_generation: 4 },
    { share_task: "t-aaaa1111", help: true },
  ]);
});

test("a launch without its room is refused before it reaches the service", async () => {
  const verb = registeredVerb("rpc", "world.launch");
  if (!verb) throw new Error("world.launch is not registered");
  expect(() =>
    admitVerb(
      verb,
      { connection_id: "box", connection_generation: 4 },
      browser,
    ),
  ).toThrow("invalid parameters");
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

test("Install on the Direct connections card is admitted and parsed", async () => {
  const { fields, call } = frontDoor();
  expect(await installDirectNet(call)).toBeNull();
  expect(fields).toEqual(["share_net install"]);
});
