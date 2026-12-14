/** What Dev B's World does with a share Dev A made with them. */
import { afterEach, describe, expect, test } from "bun:test";
import { validateContainerCoreProfile } from "../../connections/container-profile";
import { acceptedPair, DEV_A, stopPairs } from "../login/testing/pair";
import { acceptedShare } from "../peer/testing/shares";
import { HOST_KEY, LOGIN_KEY, OTHER_HOST_KEY } from "../testing/keys";
import { sharedHostProfile } from "./shared-hosts";
import { DEV_A_ADDRESS, PEOPLE } from "./testing/worlds";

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
    for (const hidden of [LOGIN_KEY, HOST_KEY, "nDev", "198.51"])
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
    b.person.current = PEOPLE[DEV_A_ADDRESS] ?? null;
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
    const { a, b, uid, shareOf } = await acceptedPair({ scopes: ["view"] });
    expect(b.profiles).toEqual([]);
    expect(b.sharing.published()[0]).not.toHaveProperty("connection_id");
    await a.sharing.commands.submit({
      id: "c-scopes",
      field: "scopes",
      uid,
      revision: shareOf(a).revision,
      scopes: ["view", "join"],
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
      detail: expect.stringContaining(`${DEV_A} revokes it`),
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
  const { a, b, tailnet } = await acceptedPair();
  tailnet.nodes.set(DEV_A_ADDRESS, {
    login: "dev-c@example.test",
    node: "nDevA1",
  });
  await b.scheduler.fire();
  const [share] = b.sharing.published();
  expect(share).toMatchObject({
    state: "active",
    problem: `That computer doesn't belong to ${DEV_A}.`,
  });
  tailnet.nodes.set(DEV_A_ADDRESS, { login: DEV_A, node: "nDevA1" });
  await b.scheduler.fire();
  expect(b.sharing.published()[0]?.problem).toBeUndefined();
  expect(a.sharing.published()[0]?.problem).toBeUndefined();
});
