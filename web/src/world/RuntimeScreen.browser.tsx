import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { bridge } from "../api";
import { injectClock } from "../clock";
import { RuntimeScreen } from "./RuntimeScreen";
import { NeedsYouMessage } from "./NeedsYouItem";
import type { WorldLeafObject } from "./worldObject";
import "../styles/tokens.css";
import "../styles/base.css";

const failures: string[] = [];
const check = (condition: unknown, message: string) => {
  if (!condition) failures.push(message);
};
const timers = new Map<number, () => void>();
let nextTimer = 0;
injectClock({
  setTimeout(callback) {
    timers.set(++nextTimer, callback);
    return nextTimer;
  },
  clearTimeout(id) {
    if (id !== undefined) timers.delete(id);
  },
});
const calls: { method: string; params: Record<string, unknown> }[] = [];
let reject = false;
Object.assign(bridge, {
  call: async (method: string, params: Record<string, unknown>) => {
    calls.push({ method, params });
    if (reject) throw new Error("Runtime is stale or replaced");
    return {
      text: "Synthetic agent screen\nstate=working is text, not a status report\n",
    };
  },
});
const host = document.createElement("div");
document.body.append(host);
const root = createRoot(host);
function changed(predicate: () => boolean) {
  if (predicate()) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => {
      if (predicate()) {
        observer.disconnect();
        resolve();
      }
    });
    observer.observe(host, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
}
async function run() {
  const screen = { pane: "tmux:fixture:%0", occupant: "process-A" };
  flushSync(() =>
    root.render(
      <RuntimeScreen
        connectionId="fixture"
        generation={1}
        screen={screen}
        active
      />,
    ),
  );
  await changed(() => host.textContent!.includes("Synthetic agent screen"));
  check(
    host.textContent!.includes("Watching only"),
    "missing watching-only label",
  );
  check(
    !host.querySelector("input, textarea, [contenteditable]"),
    "screen offered typing",
  );
  check(!host.querySelector("button"), "screen offered a control");
  window.dispatchEvent(new Event("resize"));
  host.dispatchEvent(new KeyboardEvent("keydown", { key: "x", bubbles: true }));
  check(
    calls.length === 1 &&
      calls.every((call) => call.method === "world.runtime.screen"),
    "key/resize dispatched a write",
  );
  check(
    calls[0]?.params.generation === 1 &&
      calls[0]?.params.occupant === "process-A",
    "screen target lost its owner",
  );
  reject = true;
  flushSync(() =>
    root.render(
      <RuntimeScreen
        connectionId="fixture"
        generation={2}
        screen={screen}
        active
      />,
    ),
  );
  await changed(() =>
    host.textContent!.includes("Runtime is stale or replaced"),
  );
  check(
    !host.textContent!.includes("Synthetic agent screen"),
    "a stale generation kept the old screen",
  );
  let writes = 0;
  const leaf = {
    id: "inside",
    kind: "agent",
    name: "Sample agent",
    runtime: "tmux",
    stale: false,
    actionable: false,
    viewOnly: "Watching only",
    screen,
  } as WorldLeafObject;
  flushSync(() =>
    root.render(
      <NeedsYouMessage
        item={{
          kind: "asks",
          key: "ask:sample",
          leaf,
          ask: {
            id: "sample",
            at: 1,
            question: "Which option?",
            options: ["First", "Second"],
            owner_only: false,
            actor: { label: "Sample agent", verified: true },
          },
        }}
        now={1}
        focused={false}
        stop={null}
        onChat={() => {
          writes++;
        }}
        onOpenTerminal={() => {}}
        onAnswer={async () => {
          writes++;
          return null;
        }}
        onDismiss={async () => null}
        onReviewed={async () => false}
      />,
    ),
  );
  check(
    host.textContent!.includes("Which option?") &&
      host.textContent!.includes("Watching only"),
    "linked question lost its read-only explanation",
  );
  check(
    !host.querySelector(
      "input, textarea, [contenteditable], .needs-you-replies, .needs-you-chat",
    ),
    "linked tmux question offered an answer or Chat",
  );
  check(writes === 0, "rendering a linked question sent a control");
  flushSync(() => root.unmount());
  check(timers.size === 0, "closing left a scheduled read");
}
void run()
  .catch((error) => failures.push(String(error)))
  .finally(() =>
    fetch("/result", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(failures),
    }),
  );
