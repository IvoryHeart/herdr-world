/**
 * What a person may have left running in a shared container ends with their
 * permission to open it: the container is stopped, and while it can't be,
 * the share says so, World keeps trying and nobody else is let in.
 */
import { afterEach, expect, test } from "bun:test";
import type { ShareScope } from "../../../../shared/shareGrants";
import { acceptedPair, stopPairs } from "../login/testing/pair";
import { SHARED, SHARED_INSTANCE, SHARED_TARGET } from "./testing/worlds";

afterEach(stopPairs);

const STOP = "world.containers.stop docker herdr-world-share-demo";

type Pair = Awaited<ReturnType<typeof acceptedPair>>;
const scopesTo = ({ a, uid, shareOf }: Pair, scopes: ShareScope[]) =>
  a.sharing.commands.submit({
    id: "c-scopes",
    field: "scopes",
    uid,
    revision: shareOf(a).revision,
    scopes,
  });
const revoke = ({ a, uid, shareOf }: Pair) =>
  a.sharing.commands.submit({
    id: "c-revoke",
    field: "revoke",
    uid,
    revision: shareOf(a).revision,
    container: "archive",
    confirmed: false,
  });

test("losing join stops the container; losing anything else doesn't", async () => {
  const pair = await acceptedPair({ scopes: ["ask", "join", "drive:prompt"] });
  expect(await scopesTo(pair, ["ask", "join"])).not.toHaveProperty("detail");
  expect(pair.a.engine).toEqual([]);
  const lowered = await scopesTo(pair, ["ask"]);
  expect(lowered.detail).toContain("the container was stopped");
  expect(pair.a.engine).toEqual([`${STOP} active`]);
  expect(pair.a.sharing.published()[0]).not.toHaveProperty("problem");
});

test("a person who never gave a key started nothing, so the container goes on", async () => {
  const pair = await acceptedPair({ scopes: ["ask", "join"], loginKey: null });
  expect((await scopesTo(pair, ["ask"])).state).toBe("stored");
  expect(pair.a.engine).toEqual([]);
});

test("leaving ends what the person could have left running", async () => {
  const { a, b, uid, shareOf } = await acceptedPair({ scopes: ["join"] });
  const left = await b.sharing.commands.submit({
    id: "c-leave",
    field: "leave",
    uid,
    revision: shareOf(b).revision,
  });
  expect(left.state).toBe("stored");
  expect(a.engine).toEqual([`${STOP} revoked`]);
  expect(a.ledger.get().changes.at(-1)?.summary).toContain(
    "nothing they started in it runs on",
  );
});

test("a stop that fails stays on the share, is tried again, and no one else is let in meanwhile", async () => {
  const pair = await acceptedPair({ scopes: ["join"] });
  const { a } = pair;
  a.faults.engine = true;
  const ended = await revoke(pair);
  // The revoke holds whatever the engine does, and doesn't claim more.
  expect(ended.state).toBe("stored");
  expect(ended.detail).toContain("not complete");
  expect(ended.detail).not.toContain("synthetic");
  expect(a.sharing.published()[0]).toMatchObject({
    state: "revoked",
    problem: expect.stringContaining("may still run"),
  });
  expect(a.sharing.uncontained(SHARED.id)).toBe(true);
  expect(a.sharing.uncontained("other")).toBe(false);
  const again = () =>
    a.sharing.commands.submit({
      id: "c-again",
      field: "create",
      connectionId: SHARED.id,
      ...SHARED_TARGET,
      person: "dev-c@example.test",
      network: "none",
      scopes: ["ask"],
    });
  expect(await again()).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("stop the container first"),
  });
  await a.scheduler.fire();
  expect(a.sharing.published()[0]).toHaveProperty("problem");
  a.faults.engine = false;
  await a.scheduler.fire();
  expect(a.sharing.published()[0]).not.toHaveProperty("problem");
  expect(a.sharing.uncontained(SHARED.id)).toBe(false);
  const asked = a.engine.length;
  await a.scheduler.fire();
  expect(a.engine).toHaveLength(asked);
  expect((await again()).state).toBe("stored");
});

test("a container already removed outside World has nothing left to end", async () => {
  const pair = await acceptedPair({ scopes: ["join"] });
  const { a } = pair;
  a.faults.engine = true;
  await revoke(pair);
  expect(a.sharing.published()[0]).toHaveProperty("problem");
  a.faults.gone = true;
  await a.scheduler.fire();
  expect(a.sharing.published()[0]).not.toHaveProperty("problem");
});

test("a stop retried after the container was made again leaves the new one running", async () => {
  const pair = await acceptedPair({ scopes: ["join"] });
  const { a } = pair;
  a.faults.engine = true;
  await revoke(pair);
  expect(a.sharing.published()[0]).toHaveProperty("problem");
  // The person's container is removed and the share made again: World's
  // host now names the new container.
  const replacement = "b".repeat(64);
  a.instance.id = replacement;
  const [host] = a.profiles;
  if (host?.type === "container") host.container_id = replacement;
  a.faults.engine = false;
  await a.scheduler.fire();
  // The retry named the container the person could use, found it gone, and
  // ended nothing else.
  expect(a.ended).toEqual([]);
  expect(a.sharing.published()[0]).not.toHaveProperty("problem");
  expect(a.sharing.uncontained(SHARED.id)).toBe(false);
});

test("a stop names the very container the person could use", async () => {
  const pair = await acceptedPair({ scopes: ["join"] });
  await revoke(pair);
  expect(pair.a.ended).toEqual([SHARED_INSTANCE]);
});
