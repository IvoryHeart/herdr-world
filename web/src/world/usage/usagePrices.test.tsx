import { afterEach, expect, spyOn, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { UsagePriceStatus } from "../../../../shared/usagePrices";
import { type WorldRuntimeState, worldRuntimeStore } from "../runtimeStore";
import {
  saveUsagePriceRates,
  setUsagePriceRefresh,
} from "./usagePriceCommands";
import UsagePricesPage, { modelsOf } from "./UsagePricesPage";

const restores: Array<{ mockRestore(): void }> = [];
afterEach(() => {
  for (const each of restores.splice(0)) each.mockRestore();
});

const rates = (input: number) => ({
  input,
  output: input * 5,
  cache_read: input / 10,
  cache_write: input * 1.25,
});

const status = (over: Partial<UsagePriceStatus> = {}): UsagePriceStatus => ({
  list: "built-in",
  list_date: "2026-12-01",
  refresh: "off",
  last_attempt_at: null,
  failure: null,
  own: { count: 0, from: null, models: {} },
  version: "builtin-2026-12-01",
  ...over,
});

function published(usagePrices: UsagePriceStatus | undefined, ui = {}) {
  restores.push(
    spyOn(worldRuntimeStore, "get").mockImplementation(
      () =>
        ({
          status: "ready",
          connections: [],
          uiSettings: { ui, revision: 1 },
          usagePrices,
        }) as unknown as WorldRuntimeState,
    ),
  );
}

const page = () => renderToStaticMarkup(createElement(UsagePricesPage));

test("the page shows World's published prices, the download switch and your own rates", () => {
  published(
    status({
      own: { count: 1, from: "file", models: { "claude-test-1": rates(9) } },
    }),
  );
  const html = page();
  expect(html).toContain("Built-in price list from 2026-12-01 · 1 own rate");
  expect(html).toContain("what this use would cost at API prices");
  expect(html).toContain("Download the public price list once a day");
  expect(html).not.toContain("checked");
  // The older file entry's rates show until saved here.
  expect(html).toContain('value="claude-test-1"');
  expect(html).toContain('value="45"');
  expect(html).toContain("saving here replaces it");
});

test("a failed download says when the kept list is from", () => {
  published(
    status({
      refresh: "on",
      failure: "the server answered 503",
      last_attempt_at: Date.UTC(2026, 11, 3, 6),
    }),
  );
  const html = page();
  expect(html).toContain("checked");
  expect(html).toContain(
    "Last download failed on 2026-12-03 (the server answered 503); the list from 2026-12-01 is kept",
  );
});

test("before World publishes prices the page says so and changes nothing", () => {
  published(undefined);
  const html = page();
  expect(html).toContain("World has not published its prices yet.");
  expect(html).toContain("disabled");
});

test("rows become your own rates, or say what is wrong", () => {
  const row = (model: string, input: string) => ({
    model,
    input,
    output: "10",
    cache_read: "",
    cache_write: "1.25",
  });
  // A blank row is left out; a blank price is 0.
  const blank = {
    model: "",
    input: "",
    output: "",
    cache_read: "",
    cache_write: "",
  };
  expect(modelsOf([row("claude-test-1", "2"), blank])).toEqual({
    models: {
      "claude-test-1": {
        input: 2,
        output: 10,
        cache_read: 0,
        cache_write: 1.25,
      },
    },
  });
  expect(modelsOf([row("has space", "1")])).toEqual({
    error: "“has space” is not a model name.",
  });
  expect(modelsOf([row("m", "1"), row("m", "2")])).toEqual({
    error: "m is listed twice.",
  });
  expect(modelsOf([row("m", "-1")])).toEqual({
    error: "m needs four prices of 0 or more.",
  });
  expect(modelsOf([row("m", "lots")])).toEqual({
    error: "m needs four prices of 0 or more.",
  });
});

test("both settings change through World with the value the page showed", async () => {
  const commands: unknown[] = [];
  let answer: Record<string, unknown> = { state: "stored" };
  const client = {
    call: async (method: string, params: unknown) => {
      expect(method).toBe("world.command");
      commands.push(params);
      return answer;
    },
  };
  const held = { models: { "claude-test-1": rates(1) } };
  const next = { models: { "claude-test-1": rates(2) } };
  expect(await saveUsagePriceRates(held, next, client)).toBeNull();
  expect(await setUsagePriceRefresh(null, "on", client)).toBeNull();
  expect(commands).toEqual([
    {
      id: expect.any(String),
      entity: { kind: "setting", key: "usagePriceRates" },
      field: "value",
      expected: held,
      value: next,
    },
    {
      id: expect.any(String),
      entity: { kind: "setting", key: "usagePriceRefresh" },
      field: "value",
      expected: null,
      value: "on",
    },
  ]);
  answer = {
    state: "failed",
    detail: "Your own prices changed since you looked; look again.",
  };
  expect(await saveUsagePriceRates(null, next, client)).toBe(
    "Your own prices changed since you looked; look again.",
  );
});
