import { describe, expect, jest, test } from "bun:test";
import { runInNewContext } from "node:vm";
import { createHmac } from "node:crypto";
import { Window } from "happy-dom";
import {
  createAuthHandlers,
  safeReturnPath,
  unauthenticatedLoginRedirect,
} from "./auth";
import { browserUrlFor, withLoginToken } from "../config/server-config";

const parserWindow = new Window({
  settings: {
    disableJavaScriptEvaluation: true,
    disableJavaScriptFileLoading: true,
    disableCSSFileLoading: true,
  },
});

function loginScript(markup: string): string {
  const document = new parserWindow.DOMParser().parseFromString(
    markup,
    "text/html",
  );
  const scripts = document.querySelectorAll("script:not([src])");
  if (scripts.length !== 1) throw new Error("Expected one inline login script");
  return scripts[0]!.textContent;
}

function cookieHeader(response: Response): string {
  const cookie = response.headers.get("set-cookie");
  if (!cookie) throw new Error("missing authentication cookie");
  return cookie.split(";", 1)[0];
}

describe("request authentication boundaries", () => {
  test("login script extraction is inert and respects HTML structure", () => {
    const source = 'throw new Error("keep < &amp; > as script text");';
    expect(
      loginScript(`
        <!-- <script>commented out</script> -->
        <script src="/external.js">external fallback</script>
        <SCRIPT data-note=">">${source}</SCRIPT>
      `),
    ).toBe(source);
    expect(() => loginScript("<p>No script</p>")).toThrow(
      "Expected one inline login script",
    );
    expect(() => loginScript("<script></script><script></script>")).toThrow(
      "Expected one inline login script",
    );
  });

  test("requires authentication by default", () => {
    const handlers = createAuthHandlers({
      sessionSecret: "a".repeat(64),
      password: "test-login-secret",
    });
    expect(handlers.isAuthed(new Request("http://localhost/"))).toBe(false);
  });

  test("explicitly disabled development authentication needs no password or cookie", async () => {
    const handlers = createAuthHandlers({
      sessionSecret: "a".repeat(64),
      authRequired: false,
      password: "",
      urlLoginToken: "ignored-token",
    });
    expect(handlers.isAuthed(new Request("http://localhost/"))).toBe(true);
    const page = handlers.loginPage(new Request("http://localhost/login"));
    expect(page.status).toBe(302);
    expect(page.headers.get("location")).toBe("/");
    expect(page.headers.get("cache-control")).toBe("no-store");
    const response = await handlers.handleLogin(
      new Request("http://localhost/api/login", { method: "POST" }),
      "127.0.0.1",
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true });
    expect(response.headers.has("set-cookie")).toBe(false);
    expect(
      handlers.handleTokenLogin(
        new Request("http://localhost/?token=ignored-token"),
        "127.0.0.1",
      ),
    ).toBeNull();
  });

  test("brands the login page as Herdr World", async () => {
    const handlers = createAuthHandlers({
      sessionSecret: "a".repeat(64),
      password: "fixed-test-password",
    });
    const html = await handlers
      .loginPage(new Request("http://localhost/login"))
      .text();

    expect(html).toContain("<title>Herdr World login</title>");
    expect(html).toContain('src="/herdr-world-icon-192.png"');
    expect(html).toContain('<label for="pw">Password or token</label>');
    expect(html).toContain('autocomplete="current-password"');
    expect(html).toContain('role="alert"');
    expect(
      handlers
        .loginPage(new Request("http://localhost/login"))
        .headers.get("cache-control"),
    ).toBe("no-store");
    expect(html).not.toContain("herdr-gui");
  });

  test("login preserves same-origin notification launch fragments", async () => {
    const handlers = createAuthHandlers({
      sessionSecret: "a".repeat(64),
      password: "test-login-secret",
    });
    const html = await handlers
      .loginPage(new Request("http://localhost/login"))
      .text();
    const elements: Record<string, any> = {
      login: { dataset: {} },
      pw: { value: "test-login-secret", removeAttribute() {} },
      btn: {},
      err: {},
      reveal: {},
    };
    const location = {
      href: "/login",
      hash: "#roamgate-task=example-target",
      replace(value: string) {
        this.href = value;
      },
    };
    runInNewContext(loginScript(html), {
      document: { getElementById: (id: string) => elements[id] },
      location,
      fetch: async () => ({ ok: true }),
    });
    await elements.login.onsubmit({ preventDefault() {} });
    expect(location.href).toBe("/#roamgate-task=example-target");
  });

  test.each(["credentials", "server", "network", "throttle"])(
    "login recovers from %s failures and prevents duplicate submissions",
    async (failure) => {
      const handlers = createAuthHandlers({
        sessionSecret: "a".repeat(64),
        password: "test-login-secret",
      });
      const html = await handlers
        .loginPage(new Request("http://localhost/login"))
        .text();
      let focused = false;
      const attributes: Record<string, string> = {};
      const elements: Record<string, any> = {
        login: { dataset: {} },
        pw: {
          value: "test-login-secret",
          type: "password",
          focus() {
            focused = true;
          },
          removeAttribute(name: string) {
            delete attributes[name];
          },
          setAttribute(name: string, value: string) {
            attributes[name] = value;
          },
        },
        btn: {},
        err: {},
        reveal: { setAttribute() {} },
      };
      let calls = 0;
      const pending = Promise.withResolvers<Response>();
      runInNewContext(loginScript(html), {
        document: { getElementById: (id: string) => elements[id] },
        fetch: () => {
          calls++;
          return pending.promise;
        },
      });
      elements.reveal.onclick();
      expect(elements.pw.type).toBe("text");
      elements.reveal.onclick();
      expect(elements.pw.type).toBe("password");
      const submission = elements.login.onsubmit({ preventDefault() {} });
      expect(elements.btn.disabled).toBe(true);
      await elements.login.onsubmit({ preventDefault() {} });
      expect(calls).toBe(1);
      if (failure === "network") pending.reject(new Error("offline"));
      else
        pending.resolve(
          new Response(null, {
            status:
              failure === "credentials"
                ? 401
                : failure === "throttle"
                  ? 429
                  : 500,
            headers: { "retry-after": "300" },
          }),
        );
      await submission;
      expect(elements.btn.disabled).toBe(false);
      expect(elements.btn.textContent).toBe("Log in");
      expect(elements.err.textContent).toContain(
        failure === "network"
          ? "Cannot reach"
          : failure === "throttle"
            ? "Try again in 300 seconds"
            : failure === "server"
              ? "Unable to log in"
              : "Wrong password",
      );
      expect(elements.pw.value).toBe(
        failure === "credentials" ? "" : "test-login-secret",
      );
      expect(focused).toBe(failure === "credentials");
      if (failure === "credentials")
        expect(attributes["aria-invalid"]).toBe("true");
      else expect(attributes["aria-invalid"]).toBeUndefined();
    },
  );

  test("does not derive authorization from reverse-proxy authorities", async () => {
    const handlers = createAuthHandlers({
      sessionSecret: "a".repeat(64),
      password: "fixed-test-password",
    });
    const login = await handlers.handleLogin(
      new Request("http://upstream.example/api/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password: "fixed-test-password" }),
      }),
      "127.0.0.1",
    );
    const proxiedRequest = new Request("http://upstream.example/ws", {
      headers: {
        cookie: cookieHeader(login),
        origin: "https://dashboard.example.com",
      },
    });

    expect(handlers.isAuthed(proxiedRequest)).toBe(true);
  });

  test("sets Secure behind an https public origin, only for requests under its host", async () => {
    const handlers = createAuthHandlers({
      sessionSecret: "a".repeat(64),
      password: "test-login-secret",
      publicOrigin: "https://world.example",
    });
    const login = (host: string) =>
      handlers.handleLogin(
        new Request(`http://127.0.0.1:8790/api/login`, {
          method: "POST",
          headers: { host, "content-type": "application/json" },
          body: JSON.stringify({ password: "test-login-secret" }),
        }),
        "127.0.0.1",
      );
    const proxied = (await login("world.example")).headers.get("set-cookie")!;
    expect(proxied).toContain("HttpOnly; SameSite=Lax");
    expect(proxied).toContain("; Secure");
    // The same World on its own plain loopback address keeps working.
    const local = (await login("127.0.0.1:8790")).headers.get("set-cookie")!;
    expect(local).not.toContain("; Secure");
    const plain = createAuthHandlers({
      sessionSecret: "a".repeat(64),
      password: "test-login-secret",
      publicOrigin: "http://world.example",
    });
    const response = await plain.handleLogin(
      new Request("http://127.0.0.1:8790/api/login", {
        method: "POST",
        headers: { host: "world.example", "content-type": "application/json" },
        body: JSON.stringify({ password: "test-login-secret" }),
      }),
      "127.0.0.1",
    );
    expect(response.headers.get("set-cookie")).not.toContain("; Secure");
  });

  test.each([false, true])(
    "sets Secure for both login paths with native TLS (%s)",
    async (secureCookies) => {
      const handlers = createAuthHandlers({
        sessionSecret: "a".repeat(64),
        password: "test-login-secret",
        urlLoginToken: "test-login-secret",
        secureCookies,
      });
      const login = await handlers.handleLogin(
        new Request("https://example.test/api/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ password: "test-login-secret" }),
        }),
        "127.0.0.1",
      );
      const token = handlers.handleTokenLogin(
        new Request("https://example.test/?token=test-login-secret"),
        "127.0.0.1",
      )!;
      for (const response of [login, token]) {
        const cookie = response.headers.get("set-cookie")!;
        expect(cookie.includes("; Secure")).toBe(secureCookies);
        expect(cookie).toContain("HttpOnly; SameSite=Lax");
        expect(
          handlers.isAuthed(
            new Request("https://example.test/", {
              headers: { cookie: cookieHeader(response) },
            }),
          ),
        ).toBe(true);
      }
    },
  );

  test("redirects unauthenticated HTML requests with a relative location", () => {
    const response = unauthenticatedLoginRedirect(
      new Request("http://localhost/"),
    );

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/login");
  });
});

describe("login attempt limits", () => {
  test.each(["password", "URL token"])(
    "%s shares IP rate limits, clears failures on success and expires cooldowns",
    async (mode) => {
      jest.useFakeTimers({ now: 1_700_000_000_000 });
      try {
        const handlers = createAuthHandlers({
          sessionSecret: "a".repeat(64),
          password: "test-login-secret",
          urlLoginToken: "test-login-secret",
        });
        const login = async (
          credential = "test-login-secret",
          ip = "192.0.2.1",
        ) =>
          mode === "password"
            ? handlers.handleLogin(
                new Request("http://example.test/api/login", {
                  method: "POST",
                  body: JSON.stringify({ password: credential }),
                }),
                ip,
              )
            : handlers.handleTokenLogin(
                new Request(`http://example.test/?token=${credential}`),
                ip,
              )!;
        const invalidStatus = mode === "password" ? 401 : 303;
        for (let i = 0; i < 4; i++)
          expect((await login("wrong")).status).toBe(invalidStatus);
        const authenticated = cookieHeader(await login());
        for (let i = 0; i < 5; i++)
          expect((await login("wrong")).status).toBe(invalidStatus);
        const blocked = await login();
        expect(blocked.status).toBe(429);
        expect(blocked.headers.get("retry-after")).toBe("300");
        expect(blocked.headers.get("cache-control")).toBe("no-store");
        expect(blocked.headers.has("set-cookie")).toBe(false);
        expect(
          handlers.isAuthed(
            new Request("http://example.test/", {
              headers: { cookie: authenticated },
            }),
          ),
        ).toBe(true);
        expect((await login("test-login-secret", "192.0.2.2")).status).toBe(
          mode === "password" ? 200 : 303,
        );
        // Password and URL-token entry points cannot bypass each other's cooldown.
        const otherEntry =
          mode === "password"
            ? handlers.handleTokenLogin(
                new Request("http://example.test/?token=test-login-secret"),
                "192.0.2.1",
              )!
            : await handlers.handleLogin(
                new Request("http://example.test/api/login", {
                  method: "POST",
                  body: JSON.stringify({ password: "test-login-secret" }),
                }),
                "192.0.2.1",
              );
        expect(otherEntry.status).toBe(429);
        jest.advanceTimersByTime(299_999);
        expect((await login()).headers.get("retry-after")).toBe("1");
        jest.advanceTimersByTime(1);
        expect((await login()).status).toBe(mode === "password" ? 200 : 303);

        for (let i = 0; i < 20; i++)
          expect((await login("test-login-secret", "192.0.2.3")).status).toBe(
            mode === "password" ? 200 : 303,
          );
        expect(
          (await login("test-login-secret", "192.0.2.3")).headers.get(
            "retry-after",
          ),
        ).toBe("60");
        jest.advanceTimersByTime(59_999);
        expect((await login("test-login-secret", "192.0.2.3")).status).toBe(
          429,
        );
        jest.advanceTimersByTime(1);
        expect((await login("test-login-secret", "192.0.2.3")).status).toBe(
          mode === "password" ? 200 : 303,
        );
      } finally {
        jest.useRealTimers();
      }
    },
  );

  test("reserves concurrent attempts before reading JSON and counts malformed failures", async () => {
    const handlers = createAuthHandlers({
      sessionSecret: "a".repeat(64),
      password: "test-login-secret",
    });
    const request = (body: string, ip: string) =>
      handlers.handleLogin(
        new Request("http://example.test/api/login", { method: "POST", body }),
        ip,
      );
    const statuses = await Promise.all(
      Array.from({ length: 25 }, () =>
        request(
          JSON.stringify({ password: "test-login-secret" }),
          "192.0.2.1",
        ).then((r) => r.status),
      ),
    );
    expect(statuses.filter((status) => status === 200)).toHaveLength(20);
    expect(statuses.filter((status) => status === 429)).toHaveLength(5);
    for (let i = 0; i < 5; i++)
      expect((await request("invalid json", "192.0.2.2")).status).toBe(400);
    expect(
      (
        await request(
          JSON.stringify({ password: "test-login-secret" }),
          "192.0.2.2",
        )
      ).status,
    ).toBe(429);
  });

  test("bounds IP state without evicting cooldowns and reclaims expired entries", async () => {
    jest.useFakeTimers({ now: 1_700_000_000_000 });
    try {
      const handlers = createAuthHandlers({
        sessionSecret: "a".repeat(64),
        password: "test-login-secret",
        urlLoginToken: "test-login-secret",
      });
      const login = (ip: string) =>
        handlers.handleTokenLogin(
          new Request("http://example.test/?token=wrong"),
          ip,
        )!;
      for (let i = 0; i < 5; i++) expect(login("blocked").status).toBe(303);
      for (let i = 1; i < 4096; i++) expect(login(`ip-${i}`).status).toBe(303);
      expect(login("new-ip").status).toBe(429);
      expect(login("blocked").status).toBe(429);
      jest.advanceTimersByTime(300_000);
      expect(login("new-ip").status).toBe(303);
    } finally {
      jest.useRealTimers();
    }
  });

  test("rejects oversized streamed JSON and cancels reading without Content-Length", async () => {
    const handlers = createAuthHandlers({
      sessionSecret: "a".repeat(64),
      password: "test-login-secret",
    });
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"password":"'));
        controller.enqueue(new Uint8Array(16 * 1024));
      },
      cancel() {
        cancelled = true;
      },
    });
    const response = await handlers.handleLogin(
      new Request("http://example.test/api/login", { method: "POST", body }),
      "192.0.2.1",
    );
    expect(response.status).toBe(413);
    expect(cancelled).toBe(true);
    expect(response.headers.has("set-cookie")).toBe(false);
  });

  test("slow login bodies cannot bypass a replaced IP record's cooldown", async () => {
    jest.useFakeTimers({ now: 1_700_000_000_000 });
    try {
      const handlers = createAuthHandlers({
        sessionSecret: "a".repeat(64),
        password: "test-login-secret",
      });
      let controller!: ReadableStreamDefaultController<Uint8Array>;
      const body = new ReadableStream<Uint8Array>({
        start(value) {
          controller = value;
        },
      });
      const pending = handlers.handleLogin(
        new Request("http://example.test/api/login", { method: "POST", body }),
        "192.0.2.1",
      );
      jest.advanceTimersByTime(300_000);
      for (let i = 0; i < 5; i++) {
        expect(
          (
            await handlers.handleLogin(
              new Request("http://example.test/api/login", {
                method: "POST",
                body: JSON.stringify({ password: "wrong" }),
              }),
              "192.0.2.1",
            )
          ).status,
        ).toBe(401);
      }
      controller.enqueue(
        new TextEncoder().encode(
          JSON.stringify({ password: "test-login-secret" }),
        ),
      );
      controller.close();
      const response = await pending;
      expect(response.status).toBe(429);
      expect(response.headers.has("set-cookie")).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  test.each(["wrong password", "malformed JSON"])(
    "a slow %s finishing after cooldown starts a fresh failure count",
    async (failure) => {
      jest.useFakeTimers({ now: 1_700_000_000_000 });
      try {
        const handlers = createAuthHandlers({
          sessionSecret: "a".repeat(64),
          password: "test-login-secret",
        });
        const login = (body: string | ReadableStream<Uint8Array>) =>
          handlers.handleLogin(
            new Request("http://example.test/api/login", {
              method: "POST",
              body,
            }),
            "192.0.2.1",
          );
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        const pending = login(
          new ReadableStream<Uint8Array>({
            start(value) {
              controller = value;
            },
          }),
        );
        for (let i = 0; i < 5; i++)
          expect(
            (await login(JSON.stringify({ password: "wrong" }))).status,
          ).toBe(401);
        // Keep the same IP record alive without moving its cooldown deadline.
        jest.advanceTimersByTime(299_999);
        expect(
          (await login(JSON.stringify({ password: "test-login-secret" })))
            .status,
        ).toBe(429);
        jest.advanceTimersByTime(1);
        controller.enqueue(
          new TextEncoder().encode(
            failure === "wrong password"
              ? JSON.stringify({ password: "wrong" })
              : "invalid json",
          ),
        );
        controller.close();
        const response = await pending;
        expect(response.status).toBe(failure === "wrong password" ? 401 : 400);
        expect(response.headers.has("set-cookie")).toBe(false);
        expect(
          (await login(JSON.stringify({ password: "test-login-secret" })))
            .status,
        ).toBe(200);
      } finally {
        jest.useRealTimers();
      }
    },
  );
});

describe("browser logout", () => {
  test.each(["password", "URL token"])(
    "%s reauthentication preserves the current cookie and its expiry",
    async (mode) => {
      const handlers = createAuthHandlers({
        sessionSecret: "a".repeat(64),
        password: "test-login-secret",
        urlLoginToken: "test-login-secret",
      });
      const login = async (cookie = "", credential = "test-login-secret") =>
        mode === "password"
          ? handlers.handleLogin(
              new Request("http://example.test/api/login", {
                method: "POST",
                headers: { cookie },
                body: JSON.stringify({ password: credential }),
              }),
              "127.0.0.1",
            )
          : handlers.handleTokenLogin(
              new Request(`http://example.test/?token=${credential}`, {
                headers: { cookie },
              }),
              "127.0.0.1",
            )!;
      const first = cookieHeader(await login());
      const otherBrowser = cookieHeader(await login());
      expect(otherBrowser).not.toBe(first);
      // No Set-Cookie means the browser retains both the token and original TTL.
      expect((await login(first)).headers.has("set-cookie")).toBe(false);
      expect((await login(first)).headers.has("set-cookie")).toBe(false);
      expect(
        handlers.isAuthed(
          new Request("http://example.test/", { headers: { cookie: first } }),
        ),
      ).toBe(true);
      const invalid = await login(first, "wrong");
      expect(invalid.headers.has("set-cookie")).toBe(false);
      if (mode === "password") expect(invalid.status).toBe(401);
      else expect(invalid.headers.get("location")).toBe("/login");
      const expiredPayload = Buffer.from(JSON.stringify({ exp: 0 })).toString(
        "base64url",
      );
      const expiredSignature = createHmac(
        "sha256",
        Buffer.from("a".repeat(64), "hex"),
      )
        .update(expiredPayload)
        .digest("hex");
      for (const cookie of [
        "herdr_world_auth=invalid",
        `herdr_world_auth=${expiredPayload}.${expiredSignature}`,
      ]) {
        const replaced = cookieHeader(await login(cookie));
        expect(replaced).not.toBe(cookie);
        expect(
          handlers.isAuthed(
            new Request("http://example.test/", {
              headers: { cookie: replaced },
            }),
          ),
        ).toBe(true);
      }
    },
  );

  test.each([false, true])(
    "expires the cookie with matching attributes (TLS %s)",
    async (secureCookies) => {
      const handlers = createAuthHandlers({
        sessionSecret: "a".repeat(64),
        password: "test-login-secret",
        secureCookies,
      });
      const login = () =>
        handlers.handleLogin(
          new Request("http://example.test/api/login", {
            method: "POST",
            body: JSON.stringify({ password: "test-login-secret" }),
          }),
          "127.0.0.1",
        );
      const first = cookieHeader(await login());
      const second = cookieHeader(await login());
      const logout = handlers.handleLogout(
        new Request("http://example.test/api/logout", {
          method: "POST",
          headers: { cookie: first, "x-roamgate-logout": "1" },
        }),
      );
      expect(logout.status).toBe(204);
      expect(logout.headers.get("cache-control")).toBe("no-store");
      expect(logout.headers.get("set-cookie")).toBe(
        `${first.split("=")[0]}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureCookies ? "; Secure" : ""}`,
      );
      expect(
        handlers.isAuthed(
          new Request("http://example.test/", {
            headers: { cookie: cookieHeader(logout) },
          }),
        ),
      ).toBe(false);
      expect(
        handlers.isAuthed(
          new Request("http://example.test/", { headers: { cookie: second } }),
        ),
      ).toBe(true);
      expect((await login()).status).toBe(200);
    },
  );

  test("rejects GET and cross-site logout, but allows retry without a cookie", () => {
    const handlers = createAuthHandlers({
      sessionSecret: "a".repeat(64),
      password: "test-login-secret",
    });
    for (const method of ["GET", "HEAD", "OPTIONS"]) {
      const response = handlers.handleLogout(
        new Request("http://example.test/api/logout", { method }),
      );
      expect(response.status).toBe(405);
      expect(response.headers.get("allow")).toBe("POST");
      expect(response.headers.has("set-cookie")).toBe(false);
    }
    for (const headers of [
      new Headers(),
      new Headers({ "x-roamgate-logout": "1", "sec-fetch-site": "cross-site" }),
    ]) {
      const response = handlers.handleLogout(
        new Request("http://example.test/api/logout", {
          method: "POST",
          headers,
        }),
      );
      expect(response.status).toBe(403);
      expect(response.headers.has("set-cookie")).toBe(false);
    }
    const request = new Request("http://upstream.example/api/logout", {
      method: "POST",
      headers: { "x-roamgate-logout": "1", origin: "https://proxy.example" },
    });
    expect(handlers.handleLogout(request).status).toBe(204);
    expect(handlers.handleLogout(request).status).toBe(204);
  });
});

describe("generated token login", () => {
  test("exchanges a URL token for a signed cookie and strips it", () => {
    const handlers = createAuthHandlers({
      sessionSecret: "a".repeat(64),
      password: "generated-secret",
      urlLoginToken: "generated-secret",
    });
    const response = handlers.handleTokenLogin(
      new Request(
        "http://example.test/workspace?view=terminal&token=generated-secret",
      ),
      "127.0.0.1",
    );

    expect(response?.status).toBe(303);
    expect(response?.headers.get("location")).toBe("/workspace?view=terminal");
    expect(response?.headers.get("cache-control")).toBe("no-store");
    expect(response?.headers.get("referrer-policy")).toBe("no-referrer");
    expect(
      handlers.isAuthed(
        new Request("http://example.test/", {
          headers: { cookie: cookieHeader(response!) },
        }),
      ),
    ).toBe(true);
  });

  test("removes an invalid token without creating a session", () => {
    const handlers = createAuthHandlers({
      sessionSecret: "a".repeat(64),
      password: "generated-secret",
      urlLoginToken: "generated-secret",
    });
    const response = handlers.handleTokenLogin(
      new Request("http://example.test/?token=wrong"),
      "127.0.0.1",
    );

    expect(response?.status).toBe(303);
    expect(response?.headers.get("location")).toBe("/login");
    expect(response?.headers.has("set-cookie")).toBe(false);
  });

  test("ignores token parameters when URL login is not enabled", () => {
    const handlers = createAuthHandlers({
      sessionSecret: "a".repeat(64),
      password: "fixed-test-password",
    });

    expect(
      handlers.handleTokenLogin(
        new Request("http://example.test/?token=fixed-test-password"),
        "127.0.0.1",
      ),
    ).toBeNull();
  });

  test("preserves fixed-test-password login behavior", async () => {
    const handlers = createAuthHandlers({
      sessionSecret: "a".repeat(64),
      password: "fixed-test-password",
    });
    const response = await handlers.handleLogin(
      new Request("http://example.test/api/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password: "fixed-test-password" }),
      }),
      "127.0.0.1",
    );

    expect(response.status).toBe(200);
    expect(
      handlers.isAuthed(
        new Request("http://example.test/", {
          headers: { cookie: cookieHeader(response) },
        }),
      ),
    ).toBe(true);
  });

  test("builds an encoded token URL for browser launch", () => {
    expect(withLoginToken(browserUrlFor("0.0.0.0", 8787), "secret token")).toBe(
      "http://localhost:8787/?token=secret+token",
    );
  });

  test("rejects an empty authentication secret", () => {
    expect(() =>
      createAuthHandlers({ sessionSecret: "a".repeat(64), password: "" }),
    ).toThrow("at least 8 characters");
  });
});

describe("independent session signing key", () => {
  test("password and URL token cannot forge a session cookie", async () => {
    const password = "test-login-secret";
    const sessionSecret = "a".repeat(64);
    const handlers = createAuthHandlers({
      password,
      sessionSecret,
      urlLoginToken: password,
    });
    const response = await handlers.handleLogin(
      new Request("http://localhost/api/login", {
        method: "POST",
        body: JSON.stringify({ password }),
      }),
      "127.0.0.1",
    );
    const cookie = cookieHeader(response);
    const payload = cookie.slice(cookie.indexOf("=") + 1).split(".")[0]!;
    const forged = createHmac("sha256", password).update(payload).digest("hex");
    expect(
      handlers.isAuthed(
        new Request("http://localhost/", {
          headers: {
            cookie: `${cookie.split("=")[0]}=${payload}.${forged}`,
          },
        }),
      ),
    ).toBe(false);
    expect(
      createAuthHandlers({ password, sessionSecret }).isAuthed(
        new Request("http://localhost/", {
          headers: { cookie },
        }),
      ),
    ).toBe(true);
    expect(
      createAuthHandlers({ password, sessionSecret: "b".repeat(64) }).isAuthed(
        new Request("http://localhost/", {
          headers: { cookie },
        }),
      ),
    ).toBe(false);
    expect(
      (
        await handlers.handleLogin(
          new Request("http://localhost/api/login", {
            method: "POST",
            body: JSON.stringify({ password: sessionSecret }),
          }),
          "127.0.0.2",
        )
      ).status,
    ).toBe(401);
  });

  test("rejects missing or malformed signing secrets instead of falling back to password", () => {
    for (const sessionSecret of [
      undefined,
      "",
      "password-as-signing-key",
      "a".repeat(63),
    ]) {
      expect(() =>
        createAuthHandlers({
          password: "test-login-secret",
          sessionSecret: sessionSecret as string,
        }),
      ).toThrow("256-bit session signing secret");
    }
  });
});

describe("per-World session cookies and login return paths", () => {
  const password = "test-login-secret";
  const world = (secret: string) =>
    createAuthHandlers({ sessionSecret: secret.repeat(64), password });
  const login = async (
    handlers: ReturnType<typeof createAuthHandlers>,
    origin: string,
    cookie = "",
  ) =>
    handlers.handleLogin(
      new Request(`${origin}/api/login`, {
        method: "POST",
        headers: cookie ? { cookie } : {},
        body: JSON.stringify({ password }),
      }),
      "127.0.0.1",
    );
  const page = (origin: string, cookie: string) =>
    new Request(`${origin}/town`, {
      headers: { cookie, accept: "text/html" },
    });
  const legacyCookie = async (
    handlers: ReturnType<typeof createAuthHandlers>,
  ) =>
    `herdr_world_auth=${cookieHeader(
      await login(handlers, "http://world.test:9000"),
    )
      .split("=")[1]!
      .replace(/\.h\d+$/, "")}`;

  const nameOf = (cookie: string) => cookie.split("=")[0]!;
  const tokenOf = (cookie: string) =>
    cookie
      .slice(cookie.indexOf("=") + 1)
      .split(".")
      .slice(0, 2)
      .join(".");
  const clear = (name: string) =>
    `${name}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
  const logout = (
    handlers: ReturnType<typeof createAuthHandlers>,
    origin: string,
    cookie: string,
  ) =>
    handlers.handleLogout(
      new Request(`${origin}/api/logout`, {
        method: "POST",
        headers: { cookie, "x-herdr-world-logout": "1" },
      }),
    );

  test("two Worlds with different secrets on one host stay logged in side by side", async () => {
    const first = world("a");
    const second = world("b");
    const firstCookie = cookieHeader(
      await login(first, "http://world.test:8790"),
    );
    const secondCookie = cookieHeader(
      await login(second, "http://world.test:8791", firstCookie),
    );
    expect(firstCookie).toMatch(/^herdr_world_auth_[0-9a-f]{12}=/);
    expect(secondCookie).toMatch(/^herdr_world_auth_[0-9a-f]{12}=/);
    expect(nameOf(firstCookie)).not.toBe(nameOf(secondCookie));
    // The name never shows the secret.
    expect(firstCookie).not.toContain("a".repeat(12));
    // The browser sends every cookie of the host to every port.
    const jar = `${firstCookie}; ${secondCookie}`;
    expect(first.isAuthed(page("http://world.test:8790", jar))).toBe(true);
    expect(second.isAuthed(page("http://world.test:8791", jar))).toBe(true);
    expect(first.sessionToken(page("http://world.test:8790", jar))).toBe(
      tokenOf(firstCookie),
    );
    // Neither World accepts the other's session under its own name.
    expect(
      second.isAuthed(
        page(
          "http://world.test:8791",
          `${nameOf(secondCookie)}=${tokenOf(firstCookie)}`,
        ),
      ),
    ).toBe(false);
    // Logging out of one leaves the other signed in.
    expect(
      logout(first, "http://world.test:8790", jar).headers.getSetCookie(),
    ).toEqual([clear(nameOf(firstCookie))]);
    expect(second.isAuthed(page("http://world.test:8791", secondCookie))).toBe(
      true,
    );
  });

  test("a World keeps its login when it and another World swap ports", async () => {
    // A at 8790 and B at 8791 restart as A at 8792 and B at 8790, each with
    // its own secret: the cookie names follow the secrets, not the ports.
    const a = world("a");
    const b = world("b");
    const aCookie = cookieHeader(await login(a, "http://world.test:8790"));
    const bCookie = cookieHeader(await login(b, "http://world.test:8791"));
    const jar = `${aCookie}; ${bCookie}`;
    const restartedA = world("a");
    const restartedB = world("b");
    expect(restartedB.isAuthed(page("http://world.test:8790", jar))).toBe(true);
    expect(
      restartedB.sessionCookieRefresh(page("http://world.test:8790", jar)),
    ).toEqual([]);
    // A login at B's new port writes no cookie, so A's stays as it was.
    const relogin = await login(restartedB, "http://world.test:8790", jar);
    expect(relogin.headers.getSetCookie()).toEqual([]);
    expect(restartedA.isAuthed(page("http://world.test:8792", jar))).toBe(true);
    expect(restartedA.sessionToken(page("http://world.test:8792", jar))).toBe(
      tokenOf(aCookie),
    );
  });

  test("a legacy session counts once and moves to this World's name", async () => {
    const handlers = world("a");
    const legacy = await legacyCookie(handlers);
    const other = await legacyCookie(world("b"));
    const token = legacy.split("=")[1]!;
    const own = cookieHeader(await login(handlers, "http://world.test:8790"));
    // Another World's legacy session is not this World's.
    const foreign = page("http://world.test:8790", other);
    expect(handlers.isAuthed(foreign)).toBe(false);
    expect(handlers.sessionCookieRefresh(foreign)).toEqual([]);

    const request = page("http://world.test:8790", legacy);
    expect(handlers.isAuthed(request)).toBe(true);
    expect(handlers.sessionToken(request)).toBe(token);
    const moved = handlers.sessionCookieRefresh(request);
    const [set, ...cleared] = moved.map(([, value]) => value);
    expect(moved.every(([name]) => name === "set-cookie")).toBe(true);
    // The same token, so Web Push and open sockets keep their session.
    expect(set).toStartWith(
      `${nameOf(own)}=${token}.h${Math.floor(Date.now() / 3_600_000)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=`,
    );
    expect(cleared).toEqual([clear("herdr_world_auth")]);
    // A password login while signed in this way moves the same token too.
    const relogin = await login(handlers, "http://world.test:8790", legacy);
    expect(relogin.headers.getSetCookie()).toEqual([set, ...cleared]);
    // After the move the page loads without further cookie changes.
    const after = page("http://world.test:8790", set!.split(";")[0]!);
    expect(handlers.isAuthed(after)).toBe(true);
    expect(handlers.sessionToken(after)).toBe(token);
    expect(handlers.sessionCookieRefresh(after)).toEqual([]);
    // A non-page request never rewrites cookies.
    expect(
      handlers.sessionCookieRefresh(
        new Request("http://world.test:8790/town", {
          method: "POST",
          headers: { cookie: legacy },
        }),
      ),
    ).toEqual([]);
  });

  test("logout clears every cookie a later request would accept", async () => {
    const handlers = world("a");
    const legacy = await legacyCookie(handlers);
    const own = cookieHeader(await login(handlers, "http://world.test:8790"));
    // Many visits through many ports leave one name, not one per port.
    const ports = Array.from({ length: 40 }, (_, i) => 8800 + i);
    const names = new Set<string>();
    for (const port of ports)
      for (const set of (
        await login(handlers, `http://world.test:${port}`)
      ).headers.getSetCookie())
        names.add(nameOf(set));
    expect([...names]).toEqual([nameOf(own)]);
    // Port-named cookies from an earlier build of #1250 are not sessions.
    const portNamed = `herdr_world_auth_8790=${tokenOf(own)}`;
    expect(handlers.isAuthed(page("http://world.test:8790", portNamed))).toBe(
      false,
    );
    const jar = `${portNamed}; ${own}; ${legacy}`;
    const response = logout(handlers, "http://world.test:8790", jar);
    expect(response.status).toBe(204);
    expect(response.headers.getSetCookie()).toEqual([
      clear(nameOf(own)),
      clear("herdr_world_auth"),
    ]);
    // What the browser still holds after those cookies go signs nobody in.
    expect(handlers.isAuthed(page("http://world.test:8790", portNamed))).toBe(
      false,
    );
  });

  /** A browser's cookies for one host: every World's Set-Cookie lands here. */
  const cookieJar = () => {
    const cookies = new Map<string, string>();
    return {
      apply(response: Response | [string, string][]) {
        const sets =
          response instanceof Response
            ? response.headers.getSetCookie()
            : response.map(([, value]) => value);
        for (const set of sets) {
          const pair = set.split(";", 1)[0]!;
          const name = nameOf(pair);
          if (/Max-Age=0(;|$)/.test(set)) cookies.delete(name);
          else cookies.set(name, pair);
        }
      },
      get header() {
        return [...cookies.values()].join("; ");
      },
      get size() {
        return cookies.size;
      },
    };
  };
  /** An unsigned World token payload, as another World's cookie holds it. */
  const otherToken = (iat: number, exp: number) =>
    `${Buffer.from(JSON.stringify({ iat, exp, nonce: "0" })).toString("base64url")}.sig`;

  test("a World stays logged in while many previews come and go", async () => {
    // Log in to A, then to 24 short-lived previews with their own secrets,
    // then to B: A and B are both still logged in.
    const jar = cookieJar();
    const a = world("a");
    jar.apply(await login(a, "http://world.test:8790", jar.header));
    for (let i = 0; i < 24; i++) {
      const preview = createAuthHandlers({
        sessionSecret: (i + 1).toString(16).padStart(64, "c"),
        password,
      });
      jar.apply(
        await login(preview, `http://world.test:${8800 + i}`, jar.header),
      );
    }
    const b = world("b");
    jar.apply(await login(b, "http://world.test:8791", jar.header));
    expect(jar.size).toBe(26);
    expect(a.isAuthed(page("http://world.test:8790", jar.header))).toBe(true);
    expect(b.isAuthed(page("http://world.test:8791", jar.header))).toBe(true);
  });

  test("other Worlds' cookies stay bounded, least recently seen go first", async () => {
    const handlers = world("a");
    const now = Math.floor(Date.now() / 1000);
    const hour = Math.floor(now / 3600);
    // 60 other Worlds' live cookies, stamped with the hour they were last set.
    const others = Array.from(
      { length: 60 },
      (_, i) =>
        `herdr_world_auth_${i.toString(16).padStart(12, "0")}=${otherToken(now - 86_400, now + 86_400)}.h${hour - 60 + i}`,
    );
    const legacyOther = await legacyCookie(world("b"));
    const jar = [...others, legacyOther, "unrelated=1"].join("; ");
    const response = await login(handlers, "http://world.test:8790", jar);
    const [set, ...cleared] = response.headers.getSetCookie();
    expect(set).toMatch(/^herdr_world_auth_[0-9a-f]{12}=/);
    // 61 live other World cookies, 48 kept: the 13 least recently set go.
    // The legacy one was issued this hour, so it stays.
    expect(cleared).toEqual(others.slice(0, 13).map((c) => clear(nameOf(c))));
    // Under the bound nothing live is cleared.
    const few = await login(
      handlers,
      "http://world.test:8790",
      others.slice(0, 48).join("; "),
    );
    expect(few.headers.getSetCookie()).toEqual([
      expect.stringMatching(/^herdr_world_auth_[0-9a-f]{12}=/),
    ]);
  });

  test("cookies that can sign nobody in are cleared when a World sets its own", async () => {
    const handlers = world("a");
    const now = Math.floor(Date.now() / 1000);
    const expired = `herdr_world_auth_00000000000e=${otherToken(now - 40 * 86_400, now - 10)}.h1`;
    const garbage = "herdr_world_auth_00000000000f=x.y.h1";
    const live = `herdr_world_auth_00000000000a=${otherToken(now, now + 86_400)}.h1`;
    const response = await login(
      handlers,
      "http://world.test:8790",
      [expired, garbage, live].join("; "),
    );
    const [, ...cleared] = response.headers.getSetCookie();
    expect(cleared).toEqual([clear(nameOf(expired)), clear(nameOf(garbage))]);
  });

  test("a page load stamps this World's cookie once an hour", async () => {
    const handlers = world("a");
    const own = cookieHeader(await login(handlers, "http://world.test:8790"));
    expect(
      handlers.sessionCookieRefresh(page("http://world.test:8790", own)),
    ).toEqual([]);
    const earlier = own.replace(/\.h(\d+)$/, (_, h) => `.h${Number(h) - 1}`);
    expect(earlier).not.toBe(own);
    const [[header, value]] = handlers.sessionCookieRefresh(
      page("http://world.test:8790", earlier),
    ) as [[string, string]];
    expect(header).toBe("set-cookie");
    expect(value.split(";")[0]).toBe(own);
    // An unsigned stamp never makes a forged token valid.
    expect(
      handlers.isAuthed(
        page("http://world.test:8790", `${nameOf(own)}=forged.sig.h1`),
      ),
    ).toBe(false);
  });

  test("login from /town?focusTest=1 lands on /town?focusTest=1", async () => {
    const handlers = world("a");
    const redirect = unauthenticatedLoginRedirect(
      new Request("http://world.test:8790/town?focusTest=1&token=leaked", {
        headers: { accept: "text/html" },
      }),
    );
    expect(redirect.status).toBe(302);
    const location = redirect.headers.get("location")!;
    expect(location).toBe("/login?next=%2Ftown%3FfocusTest%3D1");
    const html = await handlers
      .loginPage(new Request(`http://world.test:8790${location}`))
      .text();
    const form = new parserWindow.DOMParser()
      .parseFromString(html, "text/html")
      .getElementById("login")!;
    expect(form.getAttribute("data-next")).toBe("/town?focusTest=1");
    const elements: Record<string, any> = {
      login: { dataset: { next: form.getAttribute("data-next") } },
      pw: { value: password, removeAttribute() {} },
      btn: {},
      err: {},
      reveal: {},
    };
    const browser = {
      href: location,
      hash: "#keep",
      replace(value: string) {
        this.href = value;
      },
    };
    runInNewContext(loginScript(html), {
      document: { getElementById: (id: string) => elements[id] },
      location: browser,
      fetch: async () => ({ ok: true }),
    });
    await elements.login.onsubmit({ preventDefault() {} });
    expect(browser.href).toBe("/town?focusTest=1#keep");
    // Switches without values are carried as typed.
    expect(
      unauthenticatedLoginRedirect(
        new Request(
          "http://world.test/town?usageFixture&apartments-preview=avatars",
        ),
      ).headers.get("location"),
    ).toBe(
      `/login?next=${encodeURIComponent("/town?usageFixture&apartments-preview=avatars")}`,
    );
    expect(
      unauthenticatedLoginRedirect(
        new Request("http://world.test/"),
      ).headers.get("location"),
    ).toBe("/login");
  });

  test.each([
    "//evil.example/town",
    "/\\evil.example",
    "\\\\evil.example",
    "/town\\..\\x",
    "https://evil.example/",
    "javascript:alert(1)",
    "/\t/evil.example",
    "/\n/evil.example",
    "/.//evil.example",
    "/%2e//evil.example",
    "/..//x",
    "/a/../..//x",
    "/.%2e//x",
    "\uFF0F\uFF0Fevil.example",
    "\u2215\u2215evil.example",
    "town",
    "",
    "/login?next=%2Ftown",
    `/${"a".repeat(2048)}`,
  ])("refuses open-redirect return path %p", async (next) => {
    expect(safeReturnPath(next)).toBeNull();
    const handlers = world("a");
    const html = await handlers
      .loginPage(
        new Request(`http://world.test/login?next=${encodeURIComponent(next)}`),
      )
      .text();
    expect(html).toContain('<form id="login" data-next="/">');
  });

  test("return paths stay relative and never carry a token", () => {
    expect(safeReturnPath("/town?token=secret&focusTest=1")).toBe(
      "/town?focusTest=1",
    );
    expect(safeReturnPath("/town?token=secret")).toBe("/town");
    expect(safeReturnPath("/%2F%2Fevil.example")).toBe("/%2F%2Fevil.example");
    // Slash lookalikes (U+FF0F, U+2215) are not slashes: after a real
    // leading slash they stay one encoded path segment on this origin.
    expect(safeReturnPath("/\uFF0F/evil.example")).toBe(
      "/%EF%BC%8F/evil.example",
    );
    expect(safeReturnPath("/\u2215\u2215evil.example")).toBe(
      "/%E2%88%95%E2%88%95evil.example",
    );
    expect(safeReturnPath('/town?q="><script>')).toBe(
      "/town?q=%22%3E%3Cscript%3E",
    );
    // A URL-token login on a `//host` address lands on `/`, not that host.
    const handlers = createAuthHandlers({
      sessionSecret: "a".repeat(64),
      password,
      urlLoginToken: "url-login-token",
    });
    const response = handlers.handleTokenLogin(
      new Request("http://world.test//evil.example/?token=url-login-token"),
      "127.0.0.1",
    )!;
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/");
    const wrong = handlers.handleTokenLogin(
      new Request("http://world.test/town?focusTest=1&token=wrong"),
      "127.0.0.2",
    )!;
    expect(wrong.headers.get("location")).toBe(
      "/login?next=%2Ftown%3FfocusTest%3D1",
    );
  });
});
