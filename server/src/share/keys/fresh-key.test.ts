import { expect, test } from "bun:test";
import type { ShareRecord } from "../../storage/share-store";
import type { ShareCommand } from "../grants/command";
import type { ShareOutcome } from "../grants/commands";
import { LOGIN_KEY, OTHER_LOGIN_KEY } from "../testing/keys";
import { freshLoginKeys } from "./fresh-key";
import { fakeWorldKeys } from "./testing/keys";

const UID = "s-0123456789abcdefghijklmnop";

function share(patch: Partial<ShareRecord["grant"]> = {}): ShareRecord {
  return {
    uid: UID,
    role: "recipient",
    state: "active",
    revision: 7,
    grant: {
      person: "dev-a@example.test",
      scopes: ["join"],
      state: "accepted",
      loginKey: OTHER_LOGIN_KEY,
      ...patch,
    },
  } as ShareRecord;
}

function fresh(stored: ShareRecord | null, outcome: ShareOutcome) {
  const given: Extract<ShareCommand, { field: "login_key" }>[] = [];
  const freshen = freshLoginKeys({
    shares: { get: () => stored },
    keys: fakeWorldKeys(LOGIN_KEY),
    async give(command) {
      given.push(command);
      return outcome;
    },
  });
  return { freshen, given };
}

test("a stale key is replaced with World's own, once however many logins ask", async () => {
  const world = fresh(share(), { state: "stored", uid: UID });
  await Promise.all([world.freshen(UID), world.freshen(UID)]);
  expect(world.given).toEqual([
    {
      id: `world-login-key-${UID}`,
      field: "login_key",
      uid: UID,
      revision: 7,
      loginKey: LOGIN_KEY,
    },
  ]);
});

test("World's own key, or a share it can't open, is left alone", async () => {
  for (const stored of [
    share({ loginKey: LOGIN_KEY }),
    share({ scopes: ["ask"] }),
    share({ state: "offered" }),
    { ...share(), role: "owner" } as ShareRecord,
    null,
  ]) {
    const world = fresh(stored, { state: "stored" });
    await world.freshen(UID);
    expect(world.given).toEqual([]);
  }
});

test("a key the sharer's World refuses stops the login with its reason", async () => {
  const world = fresh(share({ loginKey: null }), {
    state: "refused",
    detail: "This share was revoked.",
  });
  await expect(world.freshen(UID)).rejects.toThrow("This share was revoked.");
});
