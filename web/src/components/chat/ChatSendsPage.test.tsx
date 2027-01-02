import { afterEach, expect, spyOn, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  type WorldRuntimeState,
  worldRuntimeStore,
} from "../../world/runtimeStore";
import { setChatNativeSends } from "./chatSendsCommand";
import ChatSendsPage from "./ChatSendsPage";

const restores: Array<{ mockRestore(): void }> = [];
afterEach(() => {
  for (const each of restores.splice(0)) each.mockRestore();
});

function published(ui: Record<string, unknown>) {
  restores.push(
    spyOn(worldRuntimeStore, "get").mockImplementation(
      () =>
        ({
          status: "ready",
          connections: [],
          uiSettings: { ui, revision: 1 },
        }) as unknown as WorldRuntimeState,
    ),
  );
}

const checked = (html: string) =>
  [...html.matchAll(/<input[^>]*value="(\w+)"[^>]*>/g)]
    .filter(([tag]) => /checked/.test(tag!))
    .map(([, value]) => value);

test("the page shows World's stored choice, waiting by default", () => {
  published({});
  expect(checked(renderToStaticMarkup(createElement(ChatSendsPage)))).toEqual([
    "wait",
  ]);
  published({ chatNativeSends: "chat" });
  const html = renderToStaticMarkup(createElement(ChatSendsPage));
  expect(checked(html)).toEqual(["chat"]);
  expect(html).toContain("A send World cannot verify still waits");
  // A value World cannot read counts as none, as World itself takes it.
  published({ chatNativeSends: "always" });
  expect(checked(renderToStaticMarkup(createElement(ChatSendsPage)))).toEqual([
    "wait",
  ]);
});

test("the choice changes through World with the value the page showed", async () => {
  const commands: unknown[] = [];
  let answer: Record<string, unknown> = { state: "stored" };
  const client = {
    call: async (method: string, params: unknown) => {
      expect(method).toBe("world.command");
      commands.push(params);
      return answer;
    },
  };
  expect(await setChatNativeSends(null, "chat", client)).toBeNull();
  expect(commands).toEqual([
    {
      id: expect.any(String),
      entity: { kind: "setting", key: "chatNativeSends" },
      field: "value",
      expected: null,
      value: "chat",
    },
  ]);
  answer = { state: "failed", detail: "The setting changed meanwhile." };
  expect(await setChatNativeSends("chat", "wait", client)).toBe(
    "The setting changed meanwhile.",
  );
  answer = {};
  expect(await setChatNativeSends("chat", "wait", client)).toBe(
    "World did not store the setting.",
  );
});
