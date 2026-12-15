/** What Dev B's World does with a share Dev A made with them. */
import { afterEach, describe, expect, test } from "bun:test";
import {
  endpointFingerprint,
  parseInvite,
} from "../../../../shared/shareGrants";
import { validateContainerCoreProfile } from "../../connections/container-profile";
import { WorldLedger } from "../../world/world-ledger";
import { acceptedPair, stopPairs } from "../login/testing/pair";
import { INVITE_LIFETIME_MS } from "../peer/protocol";
import { acceptedShare } from "../peer/testing/shares";
import { HOST_KEY, LOGIN_KEY, OTHER_HOST_KEY } from "../testing/keys";
import { sharedHostProfile } from "./shared-hosts";
import {
  DEV_A_WORLD,
  DEV_B_WORLD,
  endpointOf,
  fakeNetwork,
  PEOPLE,
  SHARED,
  SHARED_TARGET,
  shareWorld,
} from "./testing/worlds";

const DEV_A = `Dev A (World ${endpointFingerprint(endpointOf(DEV_A_WORLD))})`;
/** The first look after joining (`watch.ts`), and the one every minute after. */
const FIRST_LOOK_MS = 10_000;
const POLL_MS = 60_000;

/** Dev B opened Dev A's link and waits to be let in; Dev B's World runs. */
async function waiting() {
  const network = fakeNetwork();
  const world = (name: string) => {
    const ledger = new WorldLedger("/synthetic/ledger.json", {
      persist: false,
    });
    return {
      ledger,
      ...shareWorld(network, name, { ledger: () => ledger, publish: () => {} }),
    };
  };
  const a = world(DEV_A_WORLD);
  const b = world(DEV_B_WORLD);
  const made = await a.sharing.commands.submit({
    id: "c-create",
    field: "create",
    connectionId: SHARED.id,
    ...SHARED_TARGET,
    scopes: ["ask", "join"],
    network: "none",
  });
  const invite = parseInvite(made.invite ?? "")!;
  await b.sharing.start();
  expect(
    await b.sharing.commands.submit({
      id: "c-accept",
      field: "accept",
      invite,
    }),
  ).toMatchObject({ state: "stored" });
  const { uid } = invite;
  const shareOf = (of: typeof a) => of.shares.get(uid)!;
  const answer = (field: "allow" | "deny") =>
    a.sharing.commands.submit({
      id: `c-${field}`,
      field,
      uid,
      revision: shareOf(a).revision,
    });
  return { network, a, b, uid, shareOf, answer };
}

afterEach(stopPairs);

describe("who each World says it is", () => {
  test("both names are published, and neither key or computer is", async () => {
    const { a, b } = await acceptedPair();
    const [owned] = a.sharing.published();
    const [received] = b.sharing.published();
    expect(owned?.member).toEqual({ world: "worlddevb", name: "Dev B" });
    expect(received?.member).toEqual({ world: "worlddeva", name: "Dev A" });
    // Both people read the same two fingerprints, and compare them.
    expect(owned?.login_key).toMatch(/^ssh-ed25519 SHA256:\S{43}$/);
    expect([received?.login_key, received?.host_key]).toEqual([
      owned?.login_key,
      owned?.host_key,
    ]);
    const published = JSON.stringify([owned, received]);
    for (const hidden of [
      LOGIN_KEY,
      HOST_KEY,
      endpointOf(DEV_A_WORLD),
      endpointOf(DEV_B_WORLD),
    ])
      expect(published).not.toContain(hidden);
  });

  test("a World that says it is the other one is not believed, at either side", async () => {
    const { a, b, uid, shareOf } = await acceptedPair({ loginKey: null });
    const give = (revision: number) =>
      b.sharing.commands.submit({
        id: "c-key",
        field: "login_key",
        uid,
        revision,
        loginKey: LOGIN_KEY,
      });
    // Dev B's World now claims Dev A's identity: Dev A's World refuses it.
    b.person.current = PEOPLE[DEV_A_WORLD] ?? null;
    expect(await give(shareOf(b).revision)).toMatchObject({
      state: "refused",
      detail: expect.stringContaining("go by one identity"),
    });
    // Nor may it become a third World.
    b.person.current = { world: "worlddevc", name: "Dev B" };
    expect(await give(shareOf(b).revision)).toMatchObject({
      state: "refused",
      detail: expect.stringContaining("Another World already accepted"),
    });
    expect(shareOf(a).grant.member?.world).toBe("worlddevb");
    expect(shareOf(a).grant.loginKey).toBeNull();
    b.person.current = { world: "worlddevb", name: "Dev B" };
    // And Dev A's World claiming Dev B's identity changes nothing at Dev B's.
    a.person.current = b.person.current;
    expect((await give(shareOf(b).revision)).state).toBe("refused");
    await b.scheduler.fire();
    expect(shareOf(b).grant).toMatchObject({
      loginKey: null,
      member: { world: "worlddeva" },
    });
    expect(b.sharing.published()[0]?.problem).toContain("another share");
  });

  test("a new name is taken up; another host key than the pinned one never is", async () => {
    const { a, b, shareOf } = await acceptedPair();
    a.person.current = { world: "worlddeva", name: "Dev A at work" };
    await b.scheduler.fire();
    expect(shareOf(b).grant.member?.name).toBe("Dev A at work");
    const share = shareOf(a);
    // Dev A's store would refuse this; a changed program would not.
    const stored = a.shares.get;
    a.shares.get = (uid) => {
      const found = stored(uid);
      return found
        ? { ...found, grant: { ...share.grant, hostKey: OTHER_HOST_KEY } }
        : null;
    };
    await b.scheduler.fire();
    expect(shareOf(b).grant.hostKey).toBe(HOST_KEY);
    expect(b.sharing.published()[0]?.problem).toContain(
      "another share than the one you accepted",
    );
  });
});

describe("the host of a container another person shares", () => {
  test("its profile is one the profile service takes, however long the names", () => {
    const share = {
      ...acceptedShare({
        member: { world: "worlddeva", name: "🦊".repeat(40) },
      }),
      role: "recipient" as const,
      shareId: "a".repeat(40),
      revision: 1,
      createdAt: 0,
      updatedAt: 0,
    };
    const profile = sharedHostProfile(share);
    expect(validateContainerCoreProfile({ ...profile })).toEqual(profile);
    expect(profile.label).toContain("🦊");
  });

  test("without join there is no host to look broken; with it, one is added once", async () => {
    const { a, b, uid, shareOf } = await acceptedPair({ scopes: ["ask"] });
    expect(b.profiles).toEqual([]);
    expect(b.sharing.published()[0]).not.toHaveProperty("connection_id");
    await a.sharing.commands.submit({
      id: "c-scopes",
      field: "scopes",
      uid,
      revision: shareOf(a).revision,
      scopes: ["ask", "join"],
    });
    await b.scheduler.fire();
    await b.sharing.hostsSettled();
    expect(b.profiles).toHaveLength(1);
    expect(b.connects).toHaveLength(1);
    await b.scheduler.fire();
    await b.sharing.hostsSettled();
    expect(b.connects).toHaveLength(1);
    // Only now was the host key sent: before, they could not open it.
    expect(shareOf(b).grant.hostKey).toBe(HOST_KEY);
  });

  test("a container that can't say its host key is not opened, and is asked again", async () => {
    const pair = await acceptedPair({ hostKey: "not a key" });
    await expect(pair.port()).rejects.toThrow("hasn't sent the container's");
    pair.a.container.hostKey = HOST_KEY;
    await pair.b.scheduler.fire();
    expect(await pair.port()).toBeGreaterThan(0);
  });
});

describe("leaving", () => {
  const leaving = (uid: string, revision: number) =>
    ({ id: "c-leave", field: "leave", uid, revision }) as const;

  test("works while the other World can't be told, and says so", async () => {
    const { a, b, uid, shareOf } = await acceptedPair();
    await a.sharing.stop();
    const left = await b.sharing.commands.submit(
      leaving(uid, shareOf(b).revision),
    );
    expect(left).toMatchObject({
      state: "stored",
      detail: `${DEV_A}'s World couldn't be told, so it still lists you until they revoke it.`,
    });
    expect(b.profiles).toEqual([]);
    expect(b.sharing.published()[0]?.state).toBe("revoked");
    expect(a.sharing.published()[0]?.state).toBe("active");
  });

  test("takes the host of a share that was revoked away; the sharer can't leave", async () => {
    const { a, b, uid, shareOf } = await acceptedPair();
    expect(
      await a.sharing.commands.submit(leaving(uid, shareOf(a).revision)),
    ).toMatchObject({
      state: "refused",
      detail: expect.stringContaining("revoke it instead"),
    });
    await a.sharing.commands.submit({
      id: "c-revoke",
      field: "revoke",
      uid,
      revision: shareOf(a).revision,
      container: "archive",
      confirmed: false,
    });
    await b.scheduler.fire();
    expect(b.profiles).toHaveLength(1);
    expect(await b.sharing.commands.submit(leaving(uid, 1))).toMatchObject({
      state: "refused",
    });
    expect(
      await b.sharing.commands.submit(leaving(uid, shareOf(b).revision)),
    ).toMatchObject({ state: "stored" });
    expect(b.profiles).toEqual([]);
    expect(b.sharing.published()[0]).not.toHaveProperty("connection_id");
  });
});

test("a World that can't be asked says so on the share until it answers", async () => {
  const { a, b, network } = await acceptedPair();
  network.down.add(DEV_A_WORLD);
  await b.scheduler.fire();
  const [share] = b.sharing.published();
  expect(share).toMatchObject({
    state: "active",
    problem: "Their World couldn't be reached.",
  });
  network.down.clear();
  await b.scheduler.fire();
  expect(b.sharing.published()[0]?.problem).toBeUndefined();
  expect(a.sharing.published()[0]?.problem).toBeUndefined();
});

describe("waiting to be let in", () => {
  test("Dev B's World looks soon after joining, then every minute, and takes the share up once allowed", async () => {
    const { a, b, shareOf, answer, network } = await waiting();
    expect(b.sharing.published()[0]).toMatchObject({
      role: "recipient",
      grant: "offered",
      member: { name: "Dev A" },
    });
    // Nothing opens before Dev A allows it: no host, no key sent.
    expect(b.profiles).toEqual([]);
    expect(shareOf(b).grant.hostKey).toBeNull();
    // One quick look is due, besides the minute's.
    const looks = (delay: number) =>
      b.scheduler.delays().filter((each) => each === delay).length;
    expect(looks(FIRST_LOOK_MS)).toBe(1);
    expect(looks(POLL_MS)).toBeGreaterThan(0);
    const asked = () =>
      network.sent.filter(({ path }) => path.endsWith("/share.state")).length;
    await b.scheduler.fire(FIRST_LOOK_MS);
    expect(asked()).toBe(1);
    expect(shareOf(b).grant.state).toBe("offered");
    expect(looks(FIRST_LOOK_MS)).toBe(0);
    expect((await answer("allow")).state).toBe("stored");
    await b.scheduler.fire(POLL_MS);
    expect(asked()).toBe(2);
    expect(shareOf(b).grant).toMatchObject({
      state: "accepted",
      hostKey: HOST_KEY,
    });
    await b.sharing.hostsSettled();
    expect(b.profiles).toHaveLength(1);
    expect(b.ledger.get().changes.at(-1)).toMatchObject({
      command: "share.allow",
      actor: { label: DEV_A },
    });
    // And it goes on looking every minute, with no quick look left.
    expect(looks(POLL_MS)).toBeGreaterThan(0);
    expect(looks(FIRST_LOOK_MS)).toBe(0);
    expect(a.sharing.published()[0]?.grant).toBe("accepted");
    await b.sharing.stop();
  });

  test("leaving while waiting lets go here, and the sharer's World stops waiting too", async () => {
    const { a, b, uid, shareOf, answer } = await waiting();
    const left = await b.sharing.commands.submit({
      id: "c-leave",
      field: "leave",
      uid,
      revision: shareOf(b).revision,
    });
    expect(left).toEqual({ id: "c-leave", state: "stored", uid });
    expect(b.sharing.published()[0]?.state).toBe("revoked");
    expect(a.sharing.published()[0]?.pending).toBeUndefined();
    expect(await answer("allow")).toMatchObject({ state: "refused" });
    expect(a.ledger.get().changes.at(-1)?.summary).toContain(
      "Stopped waiting to join",
    );
    await b.sharing.stop();
  });

  test("a join the sharer denied shows revoked at the next look", async () => {
    const { b, answer } = await waiting();
    expect((await answer("deny")).state).toBe("stored");
    await b.scheduler.fire(FIRST_LOOK_MS);
    expect(b.sharing.published()[0]).toMatchObject({ state: "revoked" });
    await b.sharing.stop();
  });

  test("a join nobody answered within a day shows revoked", async () => {
    const { a, b } = await waiting();
    a.clock.now += INVITE_LIFETIME_MS;
    await b.scheduler.fire(FIRST_LOOK_MS);
    expect(b.sharing.published()[0]).toMatchObject({ state: "revoked" });
    await b.sharing.stop();
  });
});
