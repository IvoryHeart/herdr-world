import { expect, test } from "bun:test";
import { admitVerb } from "../../verbs/admission";
import { registeredVerb } from "../../verbs/registry";
import { formatInvite } from "../peer/protocol";
import { SHARE_UID } from "../peer/testing/shares";
import { LOGIN_KEY } from "../testing/keys";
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
    generation: 1,
    container_id: "c-1",
    person: " Dev-B@example.test ",
    scopes: ["ask"],
    network: "none",
  },
};
const invite = formatInvite({
  uid: SHARE_UID,
  node: "nDevA1",
  port: 4100,
  network: "none",
});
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
  value: ["ask"],
};
const revoke = {
  id: "c4",
  entity: share,
  field: "revoke",
  expected: "3",
  value: { container: "destroy", confirmed: true },
};

const loginKey = {
  id: "c5",
  entity: share,
  field: "login_key",
  expected: "2",
  value: `${LOGIN_KEY} dev-b@laptop.example.test`,
};
const leave = {
  id: "c6",
  entity: share,
  field: "leave",
  expected: "2",
  value: "",
};

test("each share command is admitted by world.command and read exactly", () => {
  const verb = registeredVerb("rpc", "world.command");
  for (const params of [
    create,
    accept,
    { ...accept, value: { ...accept.value, login_key: LOGIN_KEY } },
    scopes,
    revoke,
    loginKey,
    leave,
  ])
    admitVerb(verb, params, {
      actor: "browser",
      authorized: () => true,
      capabilities: () => new Set(["world"]),
      preconditions: () => true,
    });
  expect(parseShareCommand(create)).toMatchObject({
    person: "dev-b@example.test",
    scopes: ["ask"],
  });
  expect(parseShareCommand(accept)).toMatchObject({
    invite: { uid: SHARE_UID, node: "nDevA1", port: 4100 },
  });
  expect(
    parseShareCommand({
      ...accept,
      value: { ...accept.value, login_key: `${LOGIN_KEY} comment` },
    }),
  ).toMatchObject({ loginKey: LOGIN_KEY });
  expect(parseShareCommand(accept)).toMatchObject({ loginKey: null });
  // A key's comment often names a person's account and computer: none is kept.
  expect(parseShareCommand(loginKey)).toMatchObject({
    revision: 2,
    loginKey: LOGIN_KEY,
  });
  expect(parseShareCommand(leave)).toMatchObject({ field: "leave" });
  expect(parseShareCommand(scopes)).toMatchObject({ revision: 3 });
  expect(parseShareCommand(revoke)).toMatchObject({ confirmed: true });
  expect(
    parseShareCommand({ ...revoke, value: { container: "destroy" } }),
  ).toMatchObject({ confirmed: false });
});

test("join is a permission of its own, kept in the one order shown", () => {
  const asked = { ...scopes, value: ["drive:approve", "join", "ask"] };
  admitVerb(registeredVerb("rpc", "world.command"), asked, {
    actor: "browser",
    authorized: () => true,
    capabilities: () => new Set(["world"]),
    preconditions: () => true,
  });
  expect(parseShareCommand(asked)).toMatchObject({
    scopes: ["ask", "join", "drive:approve"],
  });
});

test("a permission to drive is refused without the one that opens the container", () => {
  for (const drive of ["drive:prompt", "drive:approve"]) {
    const lacking = ["ask", drive];
    for (const asked of [
      { ...scopes, value: lacking },
      { ...create, value: { ...create.value, scopes: lacking } },
    ])
      expect(() => parseShareCommand(asked)).toThrow(
        "needs the permission to open the container",
      );
    expect(
      parseShareCommand({ ...scopes, value: ["join", drive] }),
    ).toMatchObject({ scopes: ["join", drive] });
  }
});

test("a command about something else is left alone; a wrong share command is refused", () => {
  for (const other of [null, [], "x", {}, { entity: { kind: "setting" } }])
    expect(parseShareCommand(other)).toBeNull();
  for (const wrong of [
    { ...create, expected: "1" },
    { ...create, value: { ...create.value, person: "dev-b" } },
    { ...create, value: { ...create.value, scopes: [] } },
    { ...create, value: { ...create.value, scopes: ["ask", "ask"] } },
    { ...create, value: { ...create.value, scopes: ["admin"] } },
    { ...create, value: { ...create.value, token: "x" } },
    { ...accept, value: { ...accept.value, invite: `${invite}x.y` } },
    { ...scopes, expected: "0" },
    { ...scopes, expected: "latest" },
    { ...scopes, entity: { kind: "share", uid: "s-short" } },
    { ...revoke, value: { container: "erase" } },
    { ...revoke, field: "extend" },
    { ...loginKey, value: "" },
    { ...loginKey, value: `command="sh" ${LOGIN_KEY}` },
    { ...loginKey, value: `${LOGIN_KEY}\n${LOGIN_KEY}` },
    { ...loginKey, value: `ssh-rsa ${LOGIN_KEY.split(" ")[1]}` },
    { ...loginKey, entity: shares },
    { ...accept, value: { ...accept.value, login_key: "not a key" } },
    { ...leave, value: "now" },
    { ...leave, expected: "" },
  ])
    expect(() => parseShareCommand(wrong)).toThrow();
});
