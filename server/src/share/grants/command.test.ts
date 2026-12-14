import { expect, test } from "bun:test";
import { admitVerb } from "../../verbs/admission";
import { registeredVerb } from "../../verbs/registry";
import { formatInvite } from "../peer/protocol";
import { SHARE_UID } from "../peer/testing/shares";
import { parseShareCommand } from "./command";

const shares = { kind: "shares" };
const share = { kind: "share", uid: SHARE_UID };
const create = {
  id: "c1",
  entity: shares,
  field: "create",
  expected: "",
  value: {
    connection_id: "share-docker-demo",
    person: " Dev-B@example.test ",
    scopes: ["ask", "view"],
  },
};
const invite = formatInvite({ uid: SHARE_UID, node: "nDevA1", port: 4100 });
const accept = {
  id: "c2",
  entity: shares,
  field: "accept",
  expected: "",
  value: { invite, person: "dev-a@example.test" },
};
const scopes = {
  id: "c3",
  entity: share,
  field: "scopes",
  expected: "3",
  value: ["view"],
};
const revoke = {
  id: "c4",
  entity: share,
  field: "revoke",
  expected: "3",
  value: { container: "destroy", confirmed: true },
};

test("each share command is admitted by world.command and read exactly", () => {
  const verb = registeredVerb("rpc", "world.command");
  for (const params of [create, accept, scopes, revoke])
    admitVerb(verb, params, {
      actor: "browser",
      authorized: () => true,
      capabilities: () => new Set(["world"]),
      preconditions: () => true,
    });
  expect(parseShareCommand(create)).toMatchObject({
    person: "dev-b@example.test",
    scopes: ["view", "ask"],
  });
  expect(parseShareCommand(accept)).toMatchObject({
    invite: { uid: SHARE_UID, node: "nDevA1", port: 4100 },
  });
  expect(parseShareCommand(scopes)).toMatchObject({ revision: 3 });
  expect(parseShareCommand(revoke)).toMatchObject({ confirmed: true });
  expect(
    parseShareCommand({ ...revoke, value: { container: "destroy" } }),
  ).toMatchObject({ confirmed: false });
});

test("join is a permission of its own, kept in the one order shown", () => {
  const asked = { ...scopes, value: ["drive:approve", "join", "view"] };
  admitVerb(registeredVerb("rpc", "world.command"), asked, {
    actor: "browser",
    authorized: () => true,
    capabilities: () => new Set(["world"]),
    preconditions: () => true,
  });
  expect(parseShareCommand(asked)).toMatchObject({
    scopes: ["view", "join", "drive:approve"],
  });
});

test("a command about something else is left alone; a wrong share command is refused", () => {
  for (const other of [null, [], "x", {}, { entity: { kind: "setting" } }])
    expect(parseShareCommand(other)).toBeNull();
  for (const wrong of [
    { ...create, expected: "1" },
    { ...create, value: { ...create.value, person: "dev-b" } },
    { ...create, value: { ...create.value, scopes: [] } },
    { ...create, value: { ...create.value, scopes: ["view", "view"] } },
    { ...create, value: { ...create.value, scopes: ["admin"] } },
    { ...create, value: { ...create.value, token: "x" } },
    { ...accept, value: { ...accept.value, invite: `${invite}x.y` } },
    { ...scopes, expected: "0" },
    { ...scopes, expected: "latest" },
    { ...scopes, entity: { kind: "share", uid: "s-short" } },
    { ...revoke, value: { container: "erase" } },
    { ...revoke, field: "extend" },
  ])
    expect(() => parseShareCommand(wrong)).toThrow();
});
