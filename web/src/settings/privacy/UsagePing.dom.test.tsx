import { expect, mock, test } from "bun:test";
import { act, useSyncExternalStore } from "react";
import type {
  UsagePingChoice,
  UsagePingStatus,
} from "../../../../shared/usagePing";

if (process.env.HERDR_USAGE_PING_DOM_TEST !== "1") {
  test("usage-ping card and Privacy page in an isolated DOM runtime", async () => {
    const child = Bun.spawn([process.execPath, "test", import.meta.path], {
      env: { ...process.env, HERDR_USAGE_PING_DOM_TEST: "1" },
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
    // Every case below ran in the child.
    expect(`${stdout}\n${stderr}`).toMatch(/\b5 pass\b/);
  }, 15_000);
} else {
  const { Window } = await import("happy-dom");
  const browser = new Window({ url: "http://localhost" });
  for (const [key, value] of Object.entries({
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    HTMLInputElement: browser.HTMLInputElement,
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

  const payload = {
    schema: 1 as const,
    version: "0.4.2",
    os: "linux",
    arch: "x64",
    channel: "npm" as const,
    days_active: 1,
  };
  // World's publication as this browser's replica holds it.
  const listeners = new Set<() => void>();
  let status: UsagePingStatus | undefined;
  const publish = (next: Partial<UsagePingStatus>) => {
    status = {
      choice: null,
      sending: false,
      ask: true,
      forced_off: false,
      endpoint: "https://collector.example.org/ping",
      payload,
      last_attempt_at: null,
      ...next,
    };
    for (const listener of listeners) listener();
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  // World stores the choice and publishes it; "later" stops asking this run.
  const saves: Array<{ expected: unknown; value: UsagePingChoice }> = [];
  mock.module("./usagePingCommands", () => ({
    useWorldUsagePing: () => useSyncExternalStore(subscribe, () => status),
    setUsagePing: async (
      expected: UsagePingChoice | null,
      value: UsagePingChoice,
    ) => {
      saves.push({ expected, value });
      publish({
        ...status,
        choice: value,
        ask: false,
        sending: value === "on" && !!status?.endpoint,
      });
      return null;
    },
  }));
  const { UsagePingCard } = await import("./UsagePingCard");
  const { default: PrivacyPage } = await import("./PrivacyPage");
  const { createRoot } = await import("react-dom/client");

  const button = (name: string) =>
    [...document.querySelectorAll("button")].find(
      (each) => each.textContent === name,
    );
  const click = (name: string) =>
    act(async () => {
      button(name)!.click();
    });
  const text = () => document.body.textContent ?? "";
  const preview = () =>
    document.querySelector('pre[aria-label="What would be sent"]')?.textContent;
  const mount = async (node: React.ReactNode) => {
    document.body.innerHTML = "";
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(() => root.render(node));
    return root;
  };

  test("a fresh World asks once; the preview is the exact payload; Yes stores on and the card goes", async () => {
    saves.length = 0;
    publish({});
    const root = await mount(<UsagePingCard />);
    expect(text()).toContain("Tell the World authors it is running?");
    expect(text()).toContain("https://collector.example.org/ping");
    expect(preview()).toBeUndefined();
    // Condensed (#1998): the heading, the notice, one row with the three
    // choices and the preview, and one footnote.
    const card = document.querySelector(".usage-ping-card")!;
    expect(
      [...card.children].map((each) => each.tagName.toLowerCase()),
    ).toEqual(["h3", "p", "div", "p"]);
    expect(
      [...card.querySelectorAll(".usage-ping-actions button")].map(
        (each) => each.textContent,
      ),
    ).toEqual(["Yes", "No", "Ask later", "See what would be sent"]);
    expect(card.lastElementChild!.textContent).toBe(
      "It goes to https://collector.example.org/ping. Change it any time in Settings → This World → Privacy.",
    );
    await click("See what would be sent");
    expect(JSON.parse(preview()!)).toEqual(payload);
    await click("Yes");
    expect(saves).toEqual([{ expected: null, value: "on" }]);
    expect(document.querySelector(".usage-ping-card")).toBeNull();
    await act(() => root.unmount());
  });

  test("No and Ask later each store their choice and close the card", async () => {
    for (const [name, value] of [
      ["No", "off"],
      ["Ask later", "later"],
    ] as const) {
      saves.length = 0;
      publish({});
      const root = await mount(<UsagePingCard />);
      await click(name);
      expect(saves).toEqual([{ expected: null, value }]);
      expect(document.querySelector(".usage-ping-card")).toBeNull();
      await act(() => root.unmount());
    }
  });

  test("with no address the card says nothing is sent; when World does not ask there is no card", async () => {
    publish({ endpoint: null });
    let root = await mount(<UsagePingCard />);
    expect(text()).toContain("No collector address is set");
    await act(() => root.unmount());
    publish({ ask: false, choice: "off" });
    root = await mount(<UsagePingCard />);
    expect(document.querySelector(".usage-ping-card")).toBeNull();
    await act(() => root.unmount());
  });

  test("Settings → Privacy shows the payload and switches the ping through World", async () => {
    saves.length = 0;
    publish({ ask: false, choice: "on", sending: true });
    const root = await mount(<PrivacyPage />);
    expect(text()).toContain("On: World sends the note below once a day.");
    expect(JSON.parse(preview()!)).toEqual(payload);
    const box = document.querySelector<HTMLInputElement>(
      'input[type="checkbox"]',
    )!;
    expect(box.checked).toBe(true);
    await act(async () => box.click());
    expect(saves).toEqual([{ expected: "on", value: "off" }]);
    expect(text()).toContain("Off: World sends nothing.");
    await act(() => root.unmount());
  });

  test("the service's off switch disables the Privacy switch and says why", async () => {
    publish({ ask: false, choice: "on", forced_off: true });
    const root = await mount(<PrivacyPage />);
    const box = document.querySelector<HTMLInputElement>(
      'input[type="checkbox"]',
    )!;
    expect(box.disabled).toBe(true);
    expect(text()).toContain("HERDR_WORLD_USAGE_PING=off");
    expect(text()).toContain("On, but World sends nothing");
    await act(() => root.unmount());
  });
}
