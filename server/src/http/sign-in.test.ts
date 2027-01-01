import { describe, expect, test } from "bun:test";
import { pushSessionBinding } from "../notifications/web-push";
import { createAuthHandlers } from "./auth";
import {
  chosenPasswordProblem,
  CODE_MAX_WRONG,
  createSignIns,
  DEVICE_IDLE_MS,
  deviceName,
  GLOBAL_ATTEMPTS_PER_MINUTE,
  SIGN_IN_HEADER,
  SIGN_IN_TTL_MS,
} from "./sign-in";
import { memorySignInStorage } from "./sign-in-store";

const RECOVERY_KEY = "a".repeat(64);
const SESSION_SECRET = "b".repeat(64);
const DAY = 86_400_000;

function setup(
  options: { stored?: unknown; secretId?: string; pin?: string } = {},
) {
  // Not a whole second, as on a real clock.
  let time = 1_900_000_000_500;
  const clock = { now: () => time };
  const storage = memorySignInStorage(options.stored);
  let writes = 0;
  const counted = {
    read: storage.read,
    write: (state: Parameters<typeof storage.write>[0]) => {
      writes++;
      storage.write(state);
    },
  };
  const signIns = createSignIns({
    clock,
    storage: counted,
    secretId: options.secretId ?? "secret-1",
  });
  const auth = createAuthHandlers({
    password: RECOVERY_KEY,
    urlLoginToken: RECOVERY_KEY,
    sessionSecret: SESSION_SECRET,
    pin: options.pin,
    signIns,
    clock,
  });
  const post = (body: unknown, cookie = "", headers: HeadersInit = {}) =>
    new Request("http://world.invalid/api/login", {
      method: "POST",
      headers: { cookie, [SIGN_IN_HEADER]: "1", ...headers },
      body: JSON.stringify(body),
    });
  const page = (cookie: string) =>
    new Request("http://world.invalid/", { headers: { cookie } });
  const authed = (cookie: string) => auth.isAuthed(page(cookie));
  const signInWithLink = async () =>
    cookieOf(
      await auth.handleLinkLogin(
        post({ secret: signIns.openLink().secret }),
        "127.0.0.1",
      ),
    );
  return {
    signIns,
    auth,
    storage,
    clock,
    post,
    page,
    authed,
    signInWithLink,
    writes: () => writes,
    pass: (ms: number) => (time += ms),
  };
}

const wrongFor = (code: string) => (code === "000000" ? "111111" : "000000");
const cookieOf = (response: Response) =>
  response.headers.get("set-cookie")!.split(";", 1)[0]!;

describe("one-time links", () => {
  test("a link signs in once", () => {
    const { signIns } = setup();
    const { secret } = signIns.openLink();
    expect(signIns.redeemLink(secret, "x")).toBe("computer");
    expect(signIns.redeemLink(secret, "x")).toBeNull();
  });

  test("a link and a QR code stop working after two minutes", () => {
    const { signIns, pass } = setup();
    const link = signIns.openLink();
    const pairing = signIns.startPairing();
    pass(SIGN_IN_TTL_MS);
    expect(signIns.redeemLink(link.secret, "x")).toBeNull();
    expect(signIns.redeemLink(pairing.secret, "x")).toBeNull();
    expect(signIns.redeemCode(pairing.code, "x")).toBeNull();
    expect(signIns.pairingState(pairing.id)).toEqual({ state: "expired" });
  });

  test("with a PIN configured, the page asks for it and links and codes still sign in", async () => {
    const { signIns, auth, post, authed } = setup({ pin: "246813" });
    const html = await auth
      .loginPage(new Request("http://world.invalid/login"))
      .text();
    expect(html).toContain('id="pin-form"');
    expect(html).toContain('data-use="code"');
    expect(html).toContain("/api/login/link");
    const { secret } = signIns.openLink();
    const linked = await auth.handleLinkLogin(post({ secret }), "x");
    expect(authed(cookieOf(linked))).toBe(true);
    const { code } = signIns.startPairing();
    const paired = await auth.handleCodeLogin(post({ code }), "y");
    expect(authed(cookieOf(paired))).toBe(true);
  });

  test("a used link still opens World in a browser that is signed in", async () => {
    const { signIns, auth, post } = setup();
    const { secret } = signIns.openLink();
    const cookie = cookieOf(await auth.handleLinkLogin(post({ secret }), "x"));
    const again = await auth.handleLinkLogin(post({ secret }, cookie), "x");
    expect([again.status, again.headers.has("set-cookie")]).toEqual([
      200,
      false,
    ]);
    expect((await auth.handleLinkLogin(post({ secret }), "x")).status).toBe(
      401,
    );
    // A fresh link is spent too, and adds no second device.
    const fresh = signIns.openLink().secret;
    await auth.handleLinkLogin(post({ secret: fresh }, cookie), "x");
    expect(signIns.redeemLink(fresh, "x")).toBeNull();
    expect(signIns.list(null)).toHaveLength(1);
  });

  test("wrong codes pause the code, not the address", async () => {
    const { signIns, auth, post } = setup();
    const { code } = signIns.startPairing();
    for (let tries = 0; tries < 6; tries++)
      await auth.handleCodeLogin(post({ code: wrongFor(code) }), "192.0.2.1");
    const off = await auth.handleCodeLogin(post({ code }), "192.0.2.1");
    expect(off.status).toBe(401);
    expect(await off.json()).toEqual({ error: "code off" });
    // A new code works at once from the same address, and so does a link.
    const next = signIns.startPairing();
    expect(
      (await auth.handleCodeLogin(post({ code: next.code }), "192.0.2.1"))
        .status,
    ).toBe(200);
    const { secret } = signIns.openLink();
    expect(
      (await auth.handleLinkLogin(post({ secret }), "192.0.2.1")).status,
    ).toBe(200);
  });

  test("another site cannot spend a link or a code, nor use up its tries", async () => {
    const { signIns, auth, post } = setup();
    const { secret } = signIns.openLink();
    const pairing = signIns.startPairing();
    const noHeader = new Request("http://world.invalid/api/login/link", {
      method: "POST",
      body: JSON.stringify({ secret }),
    });
    const crossSite = { "sec-fetch-site": "cross-site" };
    expect((await auth.handleLinkLogin(noHeader, "x")).status).toBe(403);
    expect(
      (await auth.handleLinkLogin(post({ secret }, "", crossSite), "x")).status,
    ).toBe(403);
    for (let tries = 0; tries < CODE_MAX_WRONG + 1; tries++)
      expect(
        (
          await auth.handleCodeLogin(
            post({ code: wrongFor(pairing.code) }, "", crossSite),
            "x",
          )
        ).status,
      ).toBe(403);
    expect(signIns.pairingState(pairing.id)).toMatchObject({
      code_off: false,
    });
    // Both still work from World's own page.
    expect(signIns.redeemLink(secret, "x")).toBe("computer");
    expect(signIns.redeemCode(pairing.code, "x")).toBe("paired");
  });

  test("links that are no secret of World's are refused and recorded", () => {
    const { signIns } = setup();
    for (const secret of [undefined, 42, "", "x".repeat(43), "../etc"])
      expect(signIns.redeemLink(secret, "x", "192.0.2.5")).toBeNull();
    const [last] = signIns.history();
    expect(last).toMatchObject({
      event: "refused",
      reason: "link",
      address: "192.0.2.5",
      count: 5,
    });
  });
});

describe("pairing", () => {
  test("the QR secret and the six digits are one use between them", () => {
    const { signIns } = setup();
    const { id, code, secret } = signIns.startPairing();
    expect(code).toMatch(/^\d{6}$/);
    expect(
      signIns.redeemCode(` ${code.slice(0, 3)}-${code.slice(3)}`, "Phone"),
    ).toBe("paired");
    expect(signIns.redeemLink(secret, "x")).toBeNull();
    expect(signIns.redeemCode(code, "x")).toBeNull();
    expect(signIns.pairingState(id)).toEqual({
      state: "used",
      device: "Phone",
    });
  });

  test("five wrong codes from any addresses end the digits, not the QR", async () => {
    const { signIns, auth, post } = setup();
    const { id, code, secret } = signIns.startPairing();
    for (let tries = 0; tries < CODE_MAX_WRONG; tries++)
      await auth.handleCodeLogin(
        post({ code: wrongFor(code) }),
        `192.0.2.${tries}`,
      );
    expect(
      (await auth.handleCodeLogin(post({ code }), "192.0.2.99")).status,
    ).toBe(401);
    expect(signIns.pairingState(id)).toMatchObject({ code_off: true });
    expect(signIns.redeemLink(secret, "x")).toBe("paired");
  });

  test("a burst of guesses from many clients hits the shared limit", () => {
    const { signIns, pass } = setup();
    const results = Array.from(
      { length: GLOBAL_ATTEMPTS_PER_MINUTE + 5 },
      (_, index) => signIns.redeemCode("123456", "x", `198.51.100.${index}`),
    );
    expect(results.filter((result) => result === "busy")).toHaveLength(5);
    // The limit is a window: a minute later guesses count again.
    pass(60_000);
    const { code } = signIns.startPairing();
    expect(signIns.redeemCode(code, "x")).toBe("paired");
  });

  test("a burst of guesses writes the history a few times, not per guess", () => {
    const { signIns, writes } = setup();
    signIns.startPairing();
    const before = writes();
    for (let tries = 0; tries < 20; tries++)
      signIns.redeemCode("000001", "x", "192.0.2.7");
    expect(writes() - before).toBe(1);
    expect(signIns.history()[0]).toMatchObject({
      event: "refused",
      reason: "code",
      count: 20,
    });
  });

  test("a new code ends the last one; cancelling ends it too", () => {
    const { signIns } = setup();
    const first = signIns.startPairing();
    const second = signIns.startPairing();
    expect(signIns.redeemLink(first.secret, "x")).toBeNull();
    expect(signIns.pairingState(first.id)).toEqual({ state: "expired" });
    signIns.cancelPairing(second.id);
    expect(signIns.redeemLink(second.secret, "x")).toBeNull();
  });
});

describe("devices", () => {
  test("only a digest of each device's secret is stored", async () => {
    const { storage, signInWithLink, signIns } = setup();
    const cookie = await signInWithLink();
    const token = cookie.split("=")[1]!.replace(/\.h\d+$/, "");
    const stored = JSON.stringify(storage.state);
    expect(stored).not.toContain(token);
    expect(stored).not.toContain(token.split(".")[1]!);
    expect(storage.state?.devices[0]?.tokenHash).toBe(
      pushSessionBinding(token),
    );
    expect(JSON.stringify(signIns.list(token))).not.toContain(token);
    expect(signIns.list(token)[0]).toMatchObject({
      how: "computer",
      current: true,
      name: "Unknown browser",
    });
  });

  test("each sign-in gets a fresh secret of its own", async () => {
    const { signInWithLink, signIns } = setup();
    const first = await signInWithLink();
    const second = await signInWithLink();
    expect(first).not.toBe(second);
    expect(signIns.list(null)).toHaveLength(2);
  });

  test("signing a device out ends it at once, sockets and alerts too", async () => {
    const { signIns, auth, page, authed, signInWithLink } = setup();
    const cookie = await signInWithLink();
    const kept = await signInWithLink();
    const token = auth.sessionToken(page(cookie))!;
    const ended: string[] = [];
    signIns.onSignedOut((binding) => ended.push(binding));
    expect(authed(cookie)).toBe(true);
    const target = signIns.list(token).find((device) => device.current)!;
    expect(signIns.remove(target.id, null)).toBe(1);
    expect(ended).toEqual([pushSessionBinding(token)]);
    expect([authed(cookie), authed(kept)]).toEqual([false, true]);
    expect(signIns.history()[0]).toMatchObject({
      event: "signed-out",
      reason: "removed",
    });
  });

  test("sign out all keeps only the browser that asked", async () => {
    const { signIns, auth, page, authed, signInWithLink } = setup();
    const mine = await signInWithLink();
    const others = [await signInWithLink(), await signInWithLink()];
    expect(signIns.remove("all", auth.sessionToken(page(mine)))).toBe(2);
    expect([authed(mine), ...others.map(authed)]).toEqual([true, false, false]);
  });

  test("logging out removes the device", async () => {
    const { signIns, auth, page, authed, signInWithLink } = setup();
    const cookie = await signInWithLink();
    signIns.forget(auth.sessionToken(page(cookie))!);
    expect(authed(cookie)).toBe(false);
    expect(signIns.list(null)).toHaveLength(0);
  });

  test("a device unused for two weeks is signed out", async () => {
    const { signIns, authed, signInWithLink, pass } = setup();
    const busy = await signInWithLink();
    const idle = await signInWithLink();
    pass(DEVICE_IDLE_MS - DAY);
    expect(authed(busy)).toBe(true);
    pass(2 * DAY);
    expect([authed(busy), authed(idle)]).toEqual([true, false]);
    expect(
      signIns.history().find((entry) => entry.event === "signed-out"),
    ).toMatchObject({ reason: "idle" });
  });

  test("a device ends when its 30 days are up, however busy", async () => {
    const { signIns, authed, signInWithLink, pass } = setup();
    const cookie = await signInWithLink();
    for (let day = 0; day < 29; day++) {
      pass(DAY);
      expect(authed(cookie)).toBe(true);
    }
    pass(DAY);
    expect(authed(cookie)).toBe(false);
    signIns.sweep();
    expect(signIns.list(null)).toHaveLength(0);
  });

  test("the devices survive a restart; a new signing secret signs them out", async () => {
    const first = setup();
    const cookie = await first.signInWithLink();
    const restarted = setup({ stored: first.storage.state });
    expect(restarted.signIns.list(null)).toHaveLength(1);
    expect(restarted.authed(cookie)).toBe(true);
    const rotated = setup({ stored: first.storage.state, secretId: "other" });
    expect(rotated.signIns.list(null)).toHaveLength(0);
    expect(rotated.signIns.history()[0]).toMatchObject({
      event: "signed-out",
      reason: "credentials",
    });
  });

  test("a stand-in signing secret pauses the devices; they come back with their secret", async () => {
    const first = setup();
    const cookie = await first.signInWithLink();
    // A keychain locked at start: World signs with a stand-in secret, and
    // again with another one on the next locked start.
    const standIn = setup({
      stored: first.storage.state,
      secretId: "stand-in",
    });
    expect(standIn.signIns.list(null)).toHaveLength(0);
    expect(standIn.authed(cookie)).toBe(false);
    const again = setup({
      stored: standIn.storage.state,
      secretId: "stand-in-2",
    });
    expect(again.authed(cookie)).toBe(false);
    // Unlocked: the real secret is back, and so is the device.
    const unlocked = setup({ stored: again.storage.state });
    expect(unlocked.signIns.list(null)).toHaveLength(1);
    expect(unlocked.authed(cookie)).toBe(true);
    expect(unlocked.signIns.history()[0]).toMatchObject({
      event: "changed",
      reason: "devices-back",
    });
    expect(unlocked.storage.state!.paused).toEqual([]);
  });

  test("many starts under the same stand-in, each with a sign-in, keep the devices", async () => {
    const first = setup();
    const cookie = await first.signInWithLink();
    let stored = first.storage.state;
    for (let start = 0; start < 6; start++) {
      const standIn = setup({ stored, secretId: "stand-in" });
      await standIn.signInWithLink();
      stored = standIn.storage.state;
    }
    const unlocked = setup({ stored });
    expect(unlocked.authed(cookie)).toBe(true);
    expect(unlocked.storage.state!.paused).toHaveLength(1);
  });

  test("paused devices still expire, and signing every device out ends them", async () => {
    const first = setup();
    const cookie = await first.signInWithLink();
    // No earlier session can join any more, so only the device keeps the set.
    const away = setup({
      stored: { ...first.storage.state!, legacyBefore: 0 },
      secretId: "stand-in",
    });
    away.pass(DEVICE_IDLE_MS + DAY);
    away.signIns.sweep();
    expect(away.storage.state!.paused).toEqual([]);
    expect(setup({ stored: away.storage.state }).authed(cookie)).toBe(false);

    for (const end of ["all", "password"] as const) {
      const signedIn = setup();
      const kept = await signedIn.signInWithLink();
      const standIn = setup({
        stored: signedIn.storage.state,
        secretId: "stand-in",
      });
      expect(standIn.storage.state!.paused).toHaveLength(1);
      if (end === "all") standIn.signIns.remove("all", null);
      else
        await standIn.signIns.setPassword("correct horse battery staple", null);
      expect(standIn.storage.state!.paused).toEqual([]);
      expect(standIn.signIns.history()).toContainEqual(
        expect.objectContaining({ event: "signed-out", reason: end }),
      );
      expect(setup({ stored: standIn.storage.state }).authed(kept)).toBe(false);
    }
  });

  test("an unreadable store trusts no earlier session", async () => {
    const { auth, page } = setup({ stored: null });
    const earlier = unlistedCookie();
    expect(auth.isAuthed(page(earlier))).toBe(false);
  });

  test("names come from a fixed list, never from the header's own text", () => {
    expect(
      deviceName("Mozilla/5.0 (iPhone; x) Version/19.0 Safari/604.1"),
    ).toBe("Safari on iPhone");
    expect(deviceName("<script>alert(1)</script>")).toBe("Unknown browser");
    expect(deviceName(null)).toBe("Unknown browser");
  });
});

/** A session cookie signed before the device list existed. */
function unlistedCookie(): string {
  let time = 1_899_999_000_000;
  const before = createAuthHandlers({
    password: RECOVERY_KEY,
    urlLoginToken: RECOVERY_KEY,
    sessionSecret: SESSION_SECRET,
    clock: { now: () => time++ },
  });
  const response = before.handleTokenLogin(
    new Request(`http://world.invalid/login?token=${RECOVERY_KEY}`),
    "x",
  );
  return cookieOf(response!);
}

describe("sessions signed before the device list", () => {
  test("join the list once, and stay out when signed out", () => {
    const { signIns, auth, page } = setup();
    const earlier = unlistedCookie();
    expect(auth.isAuthed(page(earlier))).toBe(true);
    const [device] = signIns.list(null);
    expect(device).toMatchObject({ how: "earlier" });
    signIns.remove(device!.id, null);
    expect(auth.isAuthed(page(earlier))).toBe(false);
  });

  test("a session signed after the list started is never adopted", async () => {
    const { signIns, auth, page, signInWithLink } = setup();
    const cookie = await signInWithLink();
    signIns.forget(auth.sessionToken(page(cookie))!);
    expect(auth.isAuthed(page(cookie))).toBe(false);
  });

  test("sign out all ends adoption for every earlier session", () => {
    const { signIns, auth, page } = setup();
    const first = unlistedCookie();
    const second = unlistedCookie();
    expect(auth.isAuthed(page(first))).toBe(true);
    signIns.remove("all", null);
    expect([auth.isAuthed(page(first)), auth.isAuthed(page(second))]).toEqual([
      false,
      false,
    ]);
  });

  test("an earlier session still joins after a start under a stand-in secret", () => {
    // Upgraded, then started once with a vault World could not open, before
    // the browser came back: its earlier session joins once the key is back.
    const upgraded = setup();
    const standIn = setup({
      stored: upgraded.storage.state,
      secretId: "stand-in",
    });
    expect(standIn.storage.state!.paused).toHaveLength(1);
    const back = setup({ stored: standIn.storage.state });
    expect(back.auth.isAuthed(back.page(unlistedCookie()))).toBe(true);
    expect(back.signIns.list(null)[0]).toMatchObject({ how: "earlier" });
    // Once every earlier session has expired, the empty set goes.
    standIn.pass(31 * DAY + 1);
    standIn.signIns.sweep();
    expect(standIn.storage.state!.paused).toEqual([]);
  });

  test("adoption ends by itself once every earlier session expired", () => {
    const { auth, page, pass } = setup();
    const earlier = unlistedCookie();
    pass(31 * DAY + 1);
    expect(auth.isAuthed(page(earlier))).toBe(false);
  });
});

describe("chosen password", () => {
  test("changing it signs out every device, the asking one too", async () => {
    const { signIns, auth, post, page, authed, signInWithLink } = setup();
    await signIns.setPassword("river lantern moss", null);
    const login = (password: string) =>
      auth.handleLogin(post({ password }), "192.0.2.1");
    const byPassword = cookieOf(await login("river lantern moss"));
    expect(signIns.list(null)[0]).toMatchObject({ how: "password" });
    const mine = await signInWithLink();
    const earlier = unlistedCookie();
    const ended: [string, boolean][] = [];
    signIns.onSignedOut((binding, renewed) => ended.push([binding, renewed]));
    const asking = auth.sessionToken(page(mine))!;
    // The asking browser learns how it signed in, for its new session.
    expect(await signIns.setPassword("copper violin tide", asking)).toBe(
      "computer",
    );
    expect([authed(byPassword), authed(mine), authed(earlier)]).toEqual([
      false,
      false,
      false,
    ]);
    // Only the asking browser's sockets are told it was renewed.
    expect(ended).toContainEqual([pushSessionBinding(asking), true]);
    expect(ended.filter(([, renewed]) => renewed)).toHaveLength(1);
    expect(ended).toHaveLength(2);
    expect((await login("river lantern moss")).status).toBe(401);
    expect((await login("copper violin tide")).status).toBe(200);
    // The recovery key still works beside it.
    const byKey = await login(RECOVERY_KEY);
    expect(byKey.status).toBe(200);
    expect(signIns.history()[0]).toMatchObject({ event: "added", how: "key" });
  });

  test("changing or removing it ends waiting links and pairing codes", async () => {
    const { signIns } = setup();
    for (const password of ["river lantern moss", null]) {
      const link = signIns.openLink();
      const pairing = signIns.startPairing();
      await signIns.setPassword(password, null);
      expect(signIns.redeemLink(link.secret, "x")).toBeNull();
      expect(signIns.redeemLink(pairing.secret, "x")).toBeNull();
      expect(signIns.redeemCode(pairing.code, "x")).toBeNull();
      expect(signIns.pairingState(pairing.id)).toEqual({ state: "expired" });
    }
  });

  test("a password removed while it was being checked signs nobody in", async () => {
    const { signIns, auth, post } = setup();
    await signIns.setPassword("river lantern moss", null);
    const before = signIns.credentials();
    // The check runs on Argon2's own thread; the removal lands first.
    const typed = auth.handleLogin(
      post({ password: "river lantern moss" }),
      "192.0.2.1",
    );
    await signIns.setPassword(null, null);
    expect(signIns.credentials()).toBe(before + 1);
    expect((await typed).status).toBe(401);
    expect(signIns.list(null)).toEqual([]);
  });

  test("a password check that outlives a change gives a stale answer", async () => {
    const { signIns } = setup();
    await signIns.setPassword("river lantern moss", null);
    const checked = signIns.checkPassword("river lantern moss", () => true);
    await signIns.setPassword(null, null);
    expect(await checked).toBe(false);
  });

  test("a sign-in racing a change never outlives it", async () => {
    const { signIns, auth, post, authed } = setup();
    await signIns.setPassword("river lantern moss", null);
    // Whichever of the check and the new hash finishes first, the old
    // password's session ends with the change.
    const typed = auth.handleLogin(
      post({ password: "river lantern moss" }),
      "192.0.2.1",
    );
    await signIns.setPassword("copper violin tide", null);
    const response = await typed;
    if (response.status === 200) expect(authed(cookieOf(response))).toBe(false);
    else expect(response.status).toBe(401);
    expect(signIns.list(null)).toEqual([]);
  });

  test("only an Argon2id hash is stored", async () => {
    const { signIns, storage } = setup();
    await signIns.setPassword("river lantern moss", null);
    expect(storage.state?.password?.hash).toStartWith("$argon2id$");
    expect(JSON.stringify(storage.state)).not.toContain("river lantern");
    await signIns.setPassword(null, null);
    expect(storage.state?.password).toBeNull();
    expect(signIns.hasPassword()).toBe(false);
  });

  test("a burst of wrong passwords gets five checks, then waits", async () => {
    const { signIns, auth, post } = setup();
    await signIns.setPassword("river lantern moss", null);
    const statuses = await Promise.all(
      Array.from(
        { length: 12 },
        async () =>
          (await auth.handleLogin(post({ password: "nope" }), "192.0.2.1"))
            .status,
      ),
    );
    expect(statuses.filter((status) => status === 401)).toHaveLength(5);
    expect(statuses.filter((status) => status === 429)).toHaveLength(7);
    expect(signIns.history()[0]).toMatchObject({
      event: "refused",
      reason: "password",
      count: 5,
    });
  });

  test("refuses short and repeated passwords in plain words", () => {
    expect(chosenPasswordProblem("hunter2")).toContain("15 characters");
    expect(chosenPasswordProblem("ab".repeat(12))).toContain("repeats");
    expect(chosenPasswordProblem(42)).toBe("Enter a password.");
    expect(chosenPasswordProblem("river lantern moss")).toBeNull();
  });
});

describe("network access", () => {
  test("is off at first, kept across restarts and recorded", () => {
    const first = setup();
    expect(first.signIns.network()).toBe(false);
    first.signIns.setNetwork(true);
    first.signIns.setNetwork(true);
    expect(
      first.signIns.history().filter((e) => e.event === "changed"),
    ).toEqual([expect.objectContaining({ reason: "network-on" })]);
    const restarted = setup({ stored: first.storage.state });
    expect(restarted.signIns.network()).toBe(true);
    // A new signing secret keeps the switch: it is no sign-in.
    expect(
      setup({
        stored: first.storage.state,
        secretId: "other",
      }).signIns.network(),
    ).toBe(true);
  });
});
