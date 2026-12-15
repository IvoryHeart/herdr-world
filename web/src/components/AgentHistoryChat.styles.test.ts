import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { build } from "vite";

/** A stylesheet as the app ships it, built by the app's Vite config. */
async function builtStylesheet(file: string) {
  const result = await build({
    configFile: fileURLToPath(new URL("../../vite.config.ts", import.meta.url)),
    root: fileURLToPath(new URL("../..", import.meta.url)),
    logLevel: "silent",
    build: {
      write: false,
      emptyOutDir: false,
      manifest: false,
      rolldownOptions: {
        input: fileURLToPath(new URL(file, import.meta.url)),
      },
    },
  });
  if (Array.isArray(result) || !("output" in result)) {
    throw new Error("Expected a single stylesheet build");
  }
  const css = result.output.find((file) => file.fileName.endsWith(".css"));
  if (!css || css.type !== "asset") throw new Error("Missing built stylesheet");
  return String(css.source);
}

test("speech controls follow Copy visibility except that Stop stays visible", async () => {
  const css = await builtStylesheet("./AgentHistoryChat.css");
  for (const mobile of [false, true]) {
    const browser =
      new JSDOM(`<html data-layout="${mobile ? "mobile" : "desktop"}"><body>
      <article class="agent-history-chat-message">
        <div class="agent-history-chat-meta">
          <button class="agent-history-copy" id="copy">Copy</button>
          <button class="agent-history-copy agent-history-speak" id="speak">Speak</button>
          <button class="agent-history-copy agent-history-speak is-speaking" id="stop">Stop</button>
        </div>
      </article>
    </body></html>`);
    try {
      const { document, getComputedStyle } = browser.window;
      const style = document.createElement("style");
      style.textContent = css;
      document.head.append(style);
      const opacity = (id: string) =>
        getComputedStyle(document.getElementById(id)!).opacity;
      expect(opacity("copy")).toBe(mobile ? "1" : "0");
      expect(opacity("speak")).toBe(mobile ? "1" : "0");
      expect(opacity("stop")).toBe("1");
    } finally {
      browser.window.close();
    }
  }
});

/*
 * #1795: a new message repaints only what it changes. The conversation and
 * the minimap rail each keep a composited layer of their own, so a message
 * does not re-raster the page's layer across its whole width, and the tool
 * row's wrench is solid, so moving it never makes the GPU build a new shader
 * program. ChatFrameBudget measures the frames on the performance lane.
 */
test("Chat's conversation and minimap keep their own layers and the tool wrench is solid", async () => {
  const declarations = (css: string, selector: string) => {
    const browser = new JSDOM("<html><head></head><body></body></html>");
    try {
      const style = browser.window.document.createElement("style");
      style.textContent = css;
      browser.window.document.head.append(style);
      const rules = [...style.sheet!.cssRules].filter(
        (rule): rule is CSSStyleRule =>
          "selectorText" in rule && rule.selectorText === selector,
      );
      return Object.fromEntries(
        rules.flatMap((rule) =>
          [...rule.style].map((name) => [
            name,
            rule.style.getPropertyValue(name),
          ]),
        ),
      );
    } finally {
      browser.window.close();
    }
  };
  const chat = await builtStylesheet("./AgentHistoryChat.css");
  expect(declarations(chat, ".agent-history-chat")).toMatchObject({
    "will-change": "scroll-position",
  });
  expect(
    declarations(
      chat,
      ".agent-history-chat-tools-toggle > svg:not(.agent-history-chat-tools-chevron)",
    ),
  ).toMatchObject({ fill: "currentcolor", stroke: "none" });
  const minimap = await builtStylesheet("./ConversationMinimap.css");
  expect(declarations(minimap, ".conversation-minimap")).toMatchObject({
    "will-change": "transform",
  });
});
