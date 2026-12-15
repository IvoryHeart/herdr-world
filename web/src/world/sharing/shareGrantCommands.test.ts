import { expect, test } from "bun:test";
import type { PublishedShare } from "../../../../shared/shareGrants";
import { accepted, INVITE, offered } from "./shareGrant.fixture";
import { shareGrantCommandsOver, shareKey } from "./shareGrantCommands";
import { readPendingShares } from "./shareGrantPending";

/** A replica stand-in: the published shares change when a test says so. */
function replica() {
  let shares: PublishedShare[] = [offered];
  const listeners = new Set<() => void>();
  return {
    get: () => ({ shares }),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish: (next: PublishedShare[]) => {
      shares = next;
      for (const listener of [...listeners]) listener();
    },
  };
}

function recorder(reply: unknown) {
  const calls: { method: string; params: Record<string, unknown> }[] = [];
  const source = replica();
  const commands = shareGrantCommandsOver(async (method, params) => {
    calls.push({ method, params });
    if (reply instanceof Error) throw reply;
    return reply;
  }, source);
  return { commands, calls, source };
}

test("invite names the container, the login and the permissions, and answers with the invitation", async () => {
  const { commands, calls } = recorder({
    id: "x",
    state: "stored",
    uid: offered.uid,
    invite: INVITE,
  });
  const sent = await commands.invite(
    {
      connection_id: "box",
      generation: 2,
      container_id: "c-1",
      label: "box",
      network: "internet",
    },
    "dev-b@example.com",
    ["join"],
    "internet",
  );
  expect(calls[0]?.params).toMatchObject({
    entity: { kind: "shares" },
    field: "create",
    expected: "",
    value: {
      connection_id: "box",
      generation: 2,
      container_id: "c-1",
      person: "dev-b@example.com",
      scopes: ["join"],
      network: "internet",
    },
  });
  expect("reply" in sent && sent.reply.invite).toBe(INVITE);
  expect(readPendingShares().get(shareKey(null))).toBe("Inviting…");
});

test("accept sends the invitation as pasted and who it is from", async () => {
  const { commands, calls } = recorder({ id: "x", state: "stored", uid: "s" });
  await commands.accept(INVITE, "dev-a@example.com", null);
  expect(calls[0]?.params).toMatchObject({
    entity: { kind: "shares" },
    field: "accept",
    value: { invite: INVITE, person: "dev-a@example.com" },
  });
});

test("scopes and revoke carry the revision shown; removing carries the confirmation", async () => {
  const { commands, calls } = recorder({ id: "x", state: "stored" });
  await commands.scopes(accepted, ["join"]);
  await commands.revoke(accepted, { container: "archive" });
  await commands.revoke(accepted, { container: "destroy" });
  expect(calls.map((call) => call.params)).toMatchObject([
    {
      entity: { kind: "share", uid: accepted.uid },
      field: "scopes",
      expected: "3",
      value: ["join"],
    },
    { field: "revoke", expected: "3", value: { container: "archive" } },
    {
      field: "revoke",
      value: { container: "destroy", confirmed: true },
    },
  ]);
  expect(calls[1]?.params.value).not.toHaveProperty("confirmed");
});

test("a refusal gives the service's own sentence and clears what was pending", async () => {
  const { commands } = recorder({
    id: "x",
    state: "refused",
    detail: "Tailscale is signed out; sign in and try again.",
  });
  const sent = await commands.scopes(accepted, ["join"]);
  expect(sent).toEqual({
    why: "Tailscale is signed out; sign in and try again.",
  });
  expect(readPendingShares().has(shareKey(accepted.uid))).toBe(false);
});

test("a call that throws, or a reply that is not one, is a plain sentence and clears pending", async () => {
  const down = recorder(new Error("World is not reachable."));
  expect(await down.commands.accept(INVITE, "dev-a@example.com", null)).toEqual(
    {
      why: "World is not reachable.",
    },
  );
  const odd = recorder("nonsense");
  const sent = await odd.commands.revoke(accepted, { container: "archive" });
  expect("why" in sent && sent.why).toContain("not understood");
  expect(readPendingShares().size).toBe(0);
});

test("a stored change stays pending until World publishes it", async () => {
  const { commands, source } = recorder({ id: "x", state: "stored" });
  await commands.scopes(accepted, ["join"]);
  expect(readPendingShares().get(shareKey(accepted.uid))).toBe(
    "Saving permissions…",
  );
  source.publish([{ ...accepted, scopes: ["join"], revision: 4 }]);
  expect(readPendingShares().size).toBe(0);
});

test("the invitation of an offered share is asked for by its id only", async () => {
  const { commands, calls } = recorder({ invite: INVITE });
  expect(await commands.invitation(offered.uid)).toBe(INVITE);
  expect(calls[0]).toEqual({
    method: "world.shares.invite",
    params: { uid: offered.uid },
  });
  const odd = recorder({ invite: 4 });
  await expect(odd.commands.invitation(offered.uid)).rejects.toThrow(
    "not understood",
  );
});
