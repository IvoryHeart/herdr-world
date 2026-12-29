import { expect, mock, test } from "bun:test";
import { act, useSyncExternalStore } from "react";
import type {
  UsagePriceRatesSetting,
  UsagePriceStatus,
} from "../../../../shared/usagePrices";

if (process.env.HERDR_USAGE_PRICES_DOM_TEST !== "1") {
  test("own rates editing in an isolated DOM runtime", async () => {
    const child = Bun.spawn([process.execPath, "test", import.meta.path], {
      env: { ...process.env, HERDR_USAGE_PRICES_DOM_TEST: "1" },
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
  test("a save names the rates the edit started from, so another browser's change made meanwhile is refused, not overwritten", async () => {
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

    const rates = (input: number) => ({
      input,
      output: input * 5,
      cache_read: input / 10,
      cache_write: input * 1.25,
    });
    // World's publication as this browser's replica holds it: the stored
    // own-rates setting and the status built from it.
    const listeners = new Set<() => void>();
    let stored = null as UsagePriceRatesSetting | null;
    let status: UsagePriceStatus | undefined;
    const publish = (setting: UsagePriceRatesSetting) => {
      stored = setting;
      status = {
        list: "built-in",
        list_date: "2026-12-01",
        refresh: "off",
        last_attempt_at: null,
        failure: null,
        own: {
          count: Object.keys(setting.models).length,
          from: "settings",
          models: setting.models,
        },
        version: "builtin-2026-12-01",
      };
      for (const listener of listeners) listener();
    };
    const subscribe = (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    };
    // World's compare-and-set: it stores only when `expected` is what it holds.
    const saves: Array<{ expected: unknown; value: unknown }> = [];
    mock.module("./usagePriceCommands", () => ({
      useWorldUsagePrices: () => useSyncExternalStore(subscribe, () => status),
      useStoredUsagePriceRates: () =>
        useSyncExternalStore(subscribe, () => stored),
      useStoredUsagePriceRefresh: () => null,
      setUsagePriceRefresh: async () => null,
      saveUsagePriceRates: async (
        expected: UsagePriceRatesSetting | null,
        value: UsagePriceRatesSetting,
      ) => {
        saves.push({ expected, value });
        if (JSON.stringify(expected) !== JSON.stringify(stored))
          return "Your own prices changed since you looked; look again.";
        publish(value);
        return null;
      },
    }));
    const { default: UsagePricesPage } = await import("./UsagePricesPage");
    const { createRoot } = await import("react-dom/client");

    const field = (label: string) =>
      document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
    const button = (name: string) =>
      [...document.querySelectorAll("button")].find(
        (each) => each.textContent === name,
      )!;
    const type = (label: string, text: string) =>
      act(() => {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )!.set!.call(field(label), text);
        field(label).dispatchEvent(new Event("input", { bubbles: true }));
      });
    const click = (name: string) =>
      act(async () => {
        button(name).click();
      });
    const alert = () => document.querySelector('[role="alert"]')?.textContent;

    const original = { models: { "model-a": rates(1) } };
    publish(original);
    const container = document.createElement("div");
    document.body.append(container);
    await act(() => createRoot(container).render(<UsagePricesPage />));
    expect(field("Input price for model-a").value).toBe("1");

    // This browser starts editing; another browser then saves a changed
    // rate and a new model, and that publication arrives here.
    await type("Input price for model-a", "2");
    const theirs = { models: { "model-a": rates(3), "model-b": rates(9) } };
    await act(() => publish(theirs));
    // The draft is kept as typed while the edit is open.
    expect(field("Input price for model-a").value).toBe("2");

    await click("Save");
    expect(saves).toEqual([
      {
        expected: original,
        value: { models: { "model-a": { ...rates(1), input: 2 } } },
      },
    ]);
    // Refused: the other browser's rate and model stay.
    expect(stored).toEqual(theirs);
    expect(alert()).toBe(
      "Your own prices changed since you looked; look again.",
    );

    // Undo shows World's current rates; an edit now starts from them and saves.
    await click("Undo edits");
    expect(field("Input price for model-a").value).toBe("3");
    expect(field("Input price for model-b").value).toBe("9");
    await type("Input price for model-a", "4");
    await click("Save");
    const mine = {
      models: { "model-a": { ...rates(3), input: 4 }, "model-b": rates(9) },
    };
    expect(saves[1]).toEqual({ expected: theirs, value: mine });
    expect(stored).toEqual(mine);
    expect(alert()).toBeUndefined();
    expect(field("Input price for model-a").value).toBe("4");
  });
}
