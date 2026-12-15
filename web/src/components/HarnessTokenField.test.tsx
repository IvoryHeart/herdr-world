import { expect, mock, test } from "bun:test";
import * as React from "react";
import { HarnessTokenField } from "./HarnessTokenField";

if (process.env.HERDR_WORLD_HARNESS_TOKEN_DOM_TEST !== "1") {
  test("harness token field in an isolated DOM runtime", async () => {
    const child = Bun.spawn([process.execPath, "test", import.meta.path], {
      env: { ...process.env, HERDR_WORLD_HARNESS_TOKEN_DOM_TEST: "1" },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (code !== 0) throw new Error(`${stdout}\n${stderr}`);
    expect(code).toBe(0);
  }, 15_000);
} else {
  test("sets and clears a shared-run token without keeping its value", async () => {
    const { Window } = await import("happy-dom");
    const browser = new Window({ url: "http://localhost" });
    for (const [key, value] of Object.entries({
      window: browser,
      document: browser.document,
      navigator: browser.navigator,
      HTMLElement: browser.HTMLElement,
      Element: browser.Element,
      Node: browser.Node,
      Event: browser.Event,
      IS_REACT_ACT_ENVIRONMENT: true,
    }))
      Object.defineProperty(globalThis, key, {
        value,
        configurable: true,
        writable: true,
      });
    const { createRoot } = await import("react-dom/client");
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);

    let state: { set: boolean; kind?: string } = { set: false };
    const calls: { method: string; body: string | null }[] = [];
    const fetchImpl = mock(async (_url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      const body = typeof init?.body === "string" ? init.body : null;
      calls.push({ method, body });
      if (method === "PUT") {
        const parsed = JSON.parse(body ?? "{}");
        state =
          parsed.token === null
            ? { set: false }
            : { set: true, kind: parsed.kind };
      }
      return Response.json({ harness: "claude", ...state });
    });

    const input = () =>
      container.querySelector<HTMLInputElement>('input[type="password"]')!;
    const button = (label: string) =>
      Array.from(container.querySelectorAll("button")).find(
        (each) => each.textContent === label,
      )!;
    const badge = () => container.querySelector("[data-token-state]")!;

    await React.act(async () =>
      root.render(<HarnessTokenField harness="claude" fetchImpl={fetchImpl} />),
    );
    expect(badge().textContent).toBe("Not set");
    expect(input().value).toBe("");
    expect(button("Clear").disabled).toBe(true);
    // The same words as Share's access warning: the token is never read in
    // the container, and a run's model access is shared while it goes on.
    const { SHARED_RUN_TOKEN_NOTE } = await import(
      "../../../shared/harnessToken"
    );
    expect(container.textContent).toContain(SHARED_RUN_TOKEN_NOTE);
    expect(container.textContent).toContain(
      "everyone in the shared account can use that run's model access",
    );
    expect(container.textContent).not.toContain(
      "never shared with your teammate",
    );

    await React.act(async () => {
      container.querySelector("select")!.value = "api_key";
      container
        .querySelector("select")!
        .dispatchEvent(new window.Event("change", { bubbles: true }));
    });
    await React.act(async () => {
      input().value = "test-token-not-real";
      button("Save").click();
    });
    expect(calls.at(-1)).toEqual({
      method: "PUT",
      body: JSON.stringify({ token: "test-token-not-real", kind: "api_key" }),
    });
    expect(input().value).toBe("");
    expect(badge().textContent).toBe("Set");
    expect(container.textContent).toContain("(API key)");
    expect(container.textContent).not.toContain("test-token-not-real");
    expect(window.localStorage.length).toBe(0);

    // The first Clear only asks; Keep it sends nothing.
    const asked = calls.length;
    await React.act(async () => button("Clear").click());
    expect(calls.length).toBe(asked);
    expect(container.textContent).toContain("Delete the saved token?");
    await React.act(async () => button("Keep it").click());
    expect(calls.length).toBe(asked);
    expect(badge().textContent).toBe("Set");
    await React.act(async () => button("Clear").click());
    await React.act(async () => button("Delete token").click());
    expect(calls.at(-1)).toEqual({
      method: "PUT",
      body: JSON.stringify({ token: null }),
    });
    expect(badge().textContent).toBe("Not set");

    // An empty save is refused without a request.
    const before = calls.length;
    await React.act(async () => button("Save").click());
    expect(calls.length).toBe(before);
    expect(container.querySelector('[role="status"]')!.textContent).toBe(
      "Enter a token to save.",
    );

    // A refused save shows the service's reason and keeps nothing.
    const refusing = mock(async (_url: string, init?: RequestInit) =>
      init?.method === "PUT"
        ? Response.json({ error: "The token is not valid" }, { status: 400 })
        : Response.json({ harness: "claude", set: false }),
    );
    await React.act(async () =>
      root.render(<HarnessTokenField harness="claude" fetchImpl={refusing} />),
    );
    await React.act(async () => {
      input().value = "test-token-not-real";
      button("Save").click();
    });
    expect(container.querySelector('[role="status"]')!.textContent).toBe(
      "The token is not valid",
    );
    expect(input().value).toBe("");
    expect(badge().textContent).toBe("Not set");

    // An unreachable service leaves the status unknown with its reason.
    const down = mock(async () => {
      throw new Error("offline");
    });
    await React.act(async () =>
      root.render(<HarnessTokenField harness="codex" fetchImpl={down} />),
    );
    expect(container.querySelector('[role="status"]')!.textContent).toBe(
      "offline",
    );

    await React.act(async () => root.unmount());
  });
}
