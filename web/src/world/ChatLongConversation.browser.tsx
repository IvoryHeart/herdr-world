import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { ConnectionClient } from "../api";
import { AgentChat } from "../components/AgentChat";
import type { Pane } from "../types";
import { ResourceConnectionClientContext } from "../useConnectionClient";
import { observeCondition } from "./testing/browserEvents";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/vendor.css";

// A very long synthetic conversation (#1800): Chat shows History's newest
// window, and the service's read of the whole transcript answers both the
// window and the summary. Herdr's read of the agent's screen, for a menu it
// may show, comes after that read and is held back here.
const TOTAL = 6000;
const WINDOW = 200;
const at = "2026-11-01T12:00:00Z";
const fingerprint = "b".repeat(64);
const pane: Pane = {
  pane_id: "long",
  workspace_id: "w",
  tab_id: "t",
  terminal_id: "terminal-long",
  cwd: "/fixture",
  focused: true,
  agent: "claude",
  agent_name: "Long",
  agent_status: "idle",
  revision: 1,
};
const entry = (index: number) => ({
  id: `message-${index}`,
  role: index % 2 ? "assistant" : "user",
  kind: "message",
  text: `Message ${index + 1}. ${"Synthetic long conversation. ".repeat(6)}`,
  sent_at: at,
});
const newest = Array.from({ length: WINDOW }, (_, index) =>
  entry(TOTAL - WINDOW + index),
);
const transcript = Promise.withResolvers<void>();
const screen = Promise.withResolvers<void>();
const calls: string[] = [];
let menusAnswered = false;
const summary = {
  conversation_version: 1,
  pane_id: pane.pane_id,
  agent: "claude",
  agent_status: "idle",
  session_binding: "reported",
  session_fingerprint: fingerprint,
  session_label: "Synthetic long session",
  status: "ok",
  unavailable: null,
  deliveries: [],
  pending_prompt: null,
  latest: newest[newest.length - 1],
};
const client: ConnectionClient = {
  connectionId: "fixture",
  generation: 1,
  serverRuntimeGeneration: 7,
  isCurrent: () => true,
  acceptsServerGeneration: (generation) => generation === 7,
  async call(method, params = {}) {
    calls.push(params.menus === true ? `${method}+menus` : method);
    if (method === "agent_history.get" && typeof params.before === "string") {
      const end = Number(params.before.replace("message-", ""));
      const start = Math.max(0, end - WINDOW);
      return {
        epoch: "long",
        entries: Array.from({ length: end - start }, (_, i) =>
          entry(start + i),
        ),
        has_more: start > 0,
      };
    }
    if (method === "agent_history.get") {
      await transcript.promise;
      return {
        history_version: 2,
        mode: "snapshot",
        cursor: { epoch: "long", revision: 1 },
        window_limit: WINDOW,
        status: "ok",
        agent: "claude",
        pane_id: pane.pane_id,
        workspace_id: "w",
        tab_id: "t",
        updated_at: at,
        path: "/synthetic/long.jsonl",
        entries: newest,
      };
    }
    if (method === "agent_session.get") {
      await transcript.promise;
      return {
        status: "ok",
        agent: "claude",
        pane_id: pane.pane_id,
        path: "/synthetic/long.jsonl",
        session: { value: "synthetic-long" },
        updated_at: at,
        file: { size: 90_000_000 },
        stats: { turns: TOTAL / 2, records: TOTAL },
      };
    }
    if (method === "agent_conversation.latest") {
      await transcript.promise;
      if (params.menus === true) {
        await screen.promise;
        menusAnswered = true;
      }
      return summary;
    }
    if (method === "agent_conversation.steps") return { steps: [] };
    if (method === "agent_commands.get") return { commands: [] };
    return { ok: true };
  },
};

const host = document.createElement("div");
host.style.cssText =
  "position:fixed;inset:0;display:flex;flex-direction:column;background:var(--panel)";
document.body.append(host);
flushSync(() =>
  createRoot(host).render(
    <ResourceConnectionClientContext.Provider value={client}>
      <AgentChat pane={pane} active onClose={() => {}} />
    </ResourceConnectionClientContext.Provider>,
  ),
);

// Frame by frame: the first one that shows messages, and the first one with
// a message box to type in.
let frame = 0;
let messagesFrame = -1;
let composerFrame = -1;
let watching = true;
const watch = () => {
  frame += 1;
  if (messagesFrame < 0 && host.querySelector("[data-sequence]"))
    messagesFrame = frame;
  if (composerFrame < 0 && host.querySelector(".agent-chat-composer textarea"))
    composerFrame = frame;
  if (watching) requestAnimationFrame(watch);
};
requestAnimationFrame(watch);
const nextFrame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const visibleAtCenter = (element: Element | null) => {
  if (!element) return false;
  const box = element.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return false;
  const hit = document.elementFromPoint(
    box.left + box.width / 2,
    box.top + box.height / 2,
  );
  return !!hit && (hit === element || element.contains(hit));
};

const failures: string[] = [];
const check = (ok: boolean, message: string) => {
  if (!ok) failures.push(message);
};
try {
  await nextFrame();
  check(
    !!host.querySelector(".agent-chat-composer.is-reserved") &&
      !host.querySelector(".agent-chat-composer textarea"),
    "The message box's room is kept while the transcript is read",
  );
  check(
    calls.includes("agent_history.get") &&
      calls.includes("agent_conversation.latest+menus"),
    `Chat asked for its messages and summary at once: ${calls.join(", ")}`,
  );
  transcript.resolve();
  await observeCondition(
    () => messagesFrame > 0,
    "The long conversation's newest messages appear",
  );
  // The frame after the one that showed messages has run its layout.
  await nextFrame();
  check(
    composerFrame > 0 && composerFrame <= messagesFrame,
    `The message box appears with the first messages, not after the screen read (messages frame ${messagesFrame}, box frame ${composerFrame})`,
  );
  check(!menusAnswered, "The screen read is still out");
  const textarea = host.querySelector<HTMLTextAreaElement>(
    ".agent-chat-composer textarea",
  );
  const sendButton = host.querySelector<HTMLButtonElement>(
    '.agent-chat-composer button[aria-label="Send"]',
  );
  check(
    visibleAtCenter(textarea) && !textarea!.disabled,
    "The message box is on screen and takes typing",
  );
  check(visibleAtCenter(sendButton), "Send is on screen");
  if (textarea) {
    textarea.focus();
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )!.set!.call(textarea, "Synthetic follow-up");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await observeCondition(
      () => sendButton?.disabled === false,
      "Send is ready once something is typed",
    );
  }
  screen.resolve();
  await observeCondition(() => menusAnswered, "The screen read answers");
  await nextFrame();
  await nextFrame();
  const after = host.querySelector<HTMLTextAreaElement>(
    ".agent-chat-composer textarea",
  );
  check(
    after === textarea && after?.value === "Synthetic follow-up",
    "The menu-aware summary keeps the same message box and its text",
  );
} catch (error) {
  failures.push(String(error));
}
watching = false;
await fetch("/result", {
  method: "POST",
  body: JSON.stringify({
    failures,
    measurement: { width: innerWidth, messagesFrame, composerFrame, calls },
  }),
});
