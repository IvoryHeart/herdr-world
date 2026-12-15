/**
 * What a person may have left running in a shared container ends with their
 * permission to open it: the container is stopped, and while it can't be,
 * the share says so, World keeps trying and nobody else is let in.
 */
import { afterEach, expect, test } from "bun:test";
import type { ShareScope } from "../../../../shared/shareGrants";
import { WorldLedger } from "../../world/world-ledger";
import { acceptedPair, stopPairs } from "../login/testing/pair";
import { memoryShares } from "../peer/testing/shares";
import {
  DEV_A_ADDRESS,
  SHARED,
  SHARED_INSTANCE,
  SHARED_TARGET,
  shareWorld,
} from "./testing/worlds";

afterEach(stopPairs);

const STOP = "world.containers.stop docker herdr-world-share-demo";
const REMOVE = "world.containers.destroy docker herdr-world-share-demo";
/** The engine's id of the container the person was shut out of. */
const ID = SHARED_INSTANCE;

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

/** Dev A's World stopped and started again over the same share store. */
async function restarted({ a, tailnet }: Pair) {
  await a.sharing.stop();
  const ledger = new WorldLedger("/synthetic/ledger.json", { persist: false });
  const again = shareWorld(tailnet, DEV_A_ADDRESS, {
    ledger: () => ledger,
    publish: () => {},
    shares: memoryShares(...a.shares.list()),
  });
  return again;
}

test("what a revoke owes is stored with it, holds before the stop answers, and a restart does it (R2-A2, R2-C1)", async () => {
  const pair = await acceptedPair({ scopes: ["join"] });
  const { a } = pair;
  const stall = Promise.withResolvers<void>();
  const asked = Promise.withResolvers<void>();
  a.faults.stall = () => (asked.resolve(), stall.promise);
  const revoking = revoke(pair);
  // Stored with the revoke, naming that very container, before any stop answers.
  await asked.promise;
  expect(a.shares.get(pair.uid)).toMatchObject({
    state: "revoked",
    containment: { how: "stop", instance: ID },
  });
  expect(a.sharing.uncontained(SHARED.id)).toBe(true);
  expect(a.runsChanged()).toBeGreaterThan(0);
  // World stops before the engine answers; the next one picks it up.
  const after = await restarted(pair);
  expect(after.sharing.uncontained(SHARED.id)).toBe(true);
  await after.sharing.start();
  expect(after.engine).toEqual([`${STOP} revoked`]);
  expect(after.ended).toEqual([ID]);
  expect(after.shares.get(pair.uid)?.containment).toBeFalsy();
  expect(after.sharing.uncontained(SHARED.id)).toBe(false);
  await after.sharing.stop();
  stall.resolve();
  await revoking;
});

test("a removal that failed is retried after a restart as a removal, and only of that container", async () => {
  const pair = await acceptedPair({ scopes: ["join"] });
  const { a } = pair;
  a.faults.engine = true;
  const ended = await a.sharing.commands.submit({
    id: "c-revoke",
    field: "revoke",
    uid: pair.uid,
    revision: pair.shareOf(a).revision,
    container: "destroy",
    confirmed: true,
  });
  expect(ended.detail).toContain("not complete");
  expect(a.engine).toEqual([`${REMOVE} revoked`]);
  const after = await restarted(pair);
  after.faults.engine = true;
  await after.sharing.start();
  // Still owed: a new share of it and its runs stay refused.
  expect(after.sharing.uncontained(SHARED.id)).toBe(true);
  expect(
    await after.sharing.commands.submit({
      id: "c-again",
      field: "create",
      connectionId: SHARED.id,
      ...SHARED_TARGET,
      person: "dev-c@example.test",
      network: "none",
      scopes: ["join"],
    }),
  ).toMatchObject({ state: "refused" });
  after.faults.engine = false;
  await after.scheduler.fire();
  expect(after.engine).toEqual([`${REMOVE} revoked`, `${REMOVE} revoked`]);
  expect(after.ended).toEqual([ID]);
  expect(after.sharing.uncontained(SHARED.id)).toBe(false);
  await after.sharing.stop();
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

test("after a restart, a container made again under the name is left running; only the one owed was to end", async () => {
  const pair = await acceptedPair({ scopes: ["join"] });
  pair.a.faults.engine = true;
  await revoke(pair);
  const after = await restarted(pair);
  // Another container has the name now, and World's host names it.
  const replacement = "b".repeat(64);
  after.instance.id = replacement;
  const [host] = after.profiles;
  if (host?.type === "container") host.container_id = replacement;
  await after.sharing.start();
  expect(after.engine).toEqual([`${STOP} revoked`]);
  expect(after.ended).toEqual([]);
  expect(after.shares.get(pair.uid)?.containment).toBeFalsy();
  expect(after.sharing.uncontained(SHARED.id)).toBe(false);
  await after.scheduler.fire();
  expect(after.engine).toHaveLength(1);
  await after.sharing.stop();
});

test("join can't be given back, and nobody logs in, while what was started may still run", async () => {
  const pair = await acceptedPair({ scopes: ["ask", "join"] });
  const { a } = pair;
  a.faults.engine = true;
  expect((await scopesTo(pair, ["ask"])).detail).toContain("may still run");
  const starts = pair.started.length;
  expect(await scopesTo(pair, ["ask", "join"])).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("join can be given again"),
  });
  expect(pair.shareOf(a).grant.scopes).toEqual(["ask"]);
  expect(pair.started).toHaveLength(starts);
  a.faults.engine = false;
  await a.scheduler.fire();
  expect((await scopesTo(pair, ["ask", "join"])).state).toBe("stored");
});
