import { clock } from "../world/testing/installTestClock";
import { presentTestFrame } from "../world/testing/testClock";
import { createRef } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { AgentHistoryChat } from "./AgentHistoryChat";
import type { HistoryEntry } from "./agentHistory";
import { HISTORY_PREVIEW_CHARS } from "./AgentHistoryCard";
import { groupHistoryChatItems } from "./agentHistoryView";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/vendor.css";
import "./AgentHistoryDrawer.css";

// Reading the end of a long message (#1810). Any scroll up by the reader
// stops Chat following, by however little; only the very bottom or Jump to
// latest follows again. "Read more" opens a long message where it is,
// without moving it.

const failures: string[] = [];
function check(condition: boolean, message: string) {
  if (!condition) failures.push(message);
}

let second = 0;
const at = () => new Date(Date.UTC(2026, 11, 7, 9, 0, second++)).toISOString();
const say = (
  id: string,
  role: "user" | "assistant",
  text: string,
): HistoryEntry => ({ id, role, kind: "message", text, sent_at: at() });

const paragraph =
  "The reception queue keeps the oldest waiting agent first, and each desk shows the agent's last answer.";
const long = (count: number) =>
  Array.from(
    { length: count },
    (_, index) => `${index + 1}. ${paragraph}`,
  ).join("\n\n");

const gap = (list: HTMLElement) =>
  list.scrollHeight - list.scrollTop - list.clientHeight;
const jumpShown = (list: HTMLElement) =>
  list.querySelector(".agent-history-chat-jump") !== null;
/** A user scroll: the list moves, then the browser reports it. */
function scrollBy(list: HTMLElement, by: number) {
  list.scrollTop += by;
  list.dispatchEvent(new Event("scroll"));
}

async function run() {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const listRef = createRef<HTMLDivElement>();
  const contentRef = createRef<HTMLDivElement>();
  const grouped = new WeakMap<
    HistoryEntry[],
    ReturnType<typeof groupHistoryChatItems>
  >();
  const itemsOf = (entries: HistoryEntry[]) => {
    if (!grouped.has(entries))
      grouped.set(entries, groupHistoryChatItems(entries));
    return grouped.get(entries)!;
  };
  const show = (entries: HistoryEntry[]) =>
    flushSync(() =>
      root.render(
        <div className="agent-history-chat-frame">
          <AgentHistoryChat
            items={itemsOf(entries)}
            listRef={listRef}
            contentRef={contentRef}
            onOpen={(entry) =>
              failures.push(`Read more opened ${entry.id} in a dialog`)
            }
          />
        </div>,
      ),
    );
  const settle = async () => {
    await presentTestFrame(clock);
    await presentTestFrame(clock);
  };
  const bubble = (id: string) =>
    Array.from(
      contentRef.current!.querySelectorAll<HTMLElement>(
        ".agent-history-chat-message",
      ),
    ).find((row) => row.textContent?.includes(id))!;
  try {
    for (const [width, height] of [
      [390, 640],
      [1440, 760],
    ] as const) {
      container.style.cssText = `display:flex;flex-direction:column;height:${height}px;width:${width}px`;
      const where = `at ${width}px`;
      let entries = Array.from({ length: 20 }, (_, index) =>
        say(
          `${width}-${index}`,
          index % 2 ? "assistant" : "user",
          `Message ${index}: ${paragraph}`,
        ),
      );
      const lastId = `${width}-long-last`;
      entries = [...entries, say(lastId, "assistant", long(8))];
      show(entries);
      await settle();
      const list = listRef.current!;
      check(gap(list) < 2, `Chat should open at the newest line ${where}`);

      // A few pixels up to read the end of the long last message: Chat stops
      // following there and then.
      scrollBy(list, -30);
      await settle();
      const reading = list.scrollTop;
      check(
        jumpShown(list),
        `Scrolling up 30px should stop following and offer Jump to latest ${where}`,
      );

      // A new message, then its streaming text, leave the reader where they are.
      const streamingId = `${width}-streaming`;
      entries = [...entries, say(streamingId, "assistant", "Working on it")];
      show(entries);
      await settle();
      check(
        list.scrollTop === reading,
        `A new message moved a reader 30px up ${where} (${reading} → ${list.scrollTop})`,
      );
      entries = [
        ...entries.slice(0, -1),
        { ...entries.at(-1)!, text: `Working on it.\n\n${long(3)}` },
      ];
      show(entries);
      await settle();
      check(
        list.scrollTop === reading,
        `Streaming text moved a reader 30px up ${where} (${reading} → ${list.scrollTop})`,
      );

      // Short of the very bottom, Chat still keeps the reader's place.
      list.scrollTop = list.scrollHeight - list.clientHeight - 12;
      list.dispatchEvent(new Event("scroll"));
      await settle();
      const nearBottom = list.scrollTop;
      entries = [...entries, say(`${width}-near`, "user", "Still there?")];
      show(entries);
      await settle();
      check(
        list.scrollTop === nearBottom && jumpShown(list),
        `A new message moved a reader 12px above the end ${where} (${nearBottom} → ${list.scrollTop})`,
      );

      // At the very bottom, Chat follows again.
      list.scrollTop = list.scrollHeight;
      list.dispatchEvent(new Event("scroll"));
      await settle();
      check(
        !jumpShown(list),
        `Jump to latest should go at the very bottom ${where}`,
      );
      entries = [...entries, say(`${width}-back`, "assistant", long(2))];
      show(entries);
      await settle();
      check(
        gap(list) < 2,
        `Back at the bottom, a new message left Chat ${gap(list)}px above the newest line ${where}`,
      );

      // A message longer than the preview: "Read more" is a full-width row at
      // the shortened message's bottom edge, and opens it in place.
      const fullId = `${width}-full`;
      const full = `${fullId} ${long(40)}\n\nEnd of ${fullId}.`;
      check(
        full.length > HISTORY_PREVIEW_CHARS,
        "The long message should exceed the preview",
      );
      entries = [...entries, say(fullId, "assistant", full)];
      show(entries);
      await settle();
      const message = bubble(fullId);
      const body = message.querySelector<HTMLElement>(
        ".agent-history-chat-bubble",
      )!;
      const more = message.querySelector<HTMLButtonElement>(
        ".agent-history-chat-expand",
      );
      check(more !== null, `A long message should offer Read more ${where}`);
      if (more) {
        const row = more.getBoundingClientRect();
        const box = body.getBoundingClientRect();
        check(
          more.textContent?.trim() === "Read more" &&
            more.getAttribute("aria-expanded") === "false",
          `The control should read "Read more" ${where} (${more.textContent})`,
        );
        check(
          row.width >= box.width - 4 && box.bottom - row.bottom <= 2,
          `Read more should span the message's bottom edge ${where} (row ${row.left}–${row.right} at ${row.bottom}, message ${box.left}–${box.right} at ${box.bottom})`,
        );
        const top = message.getBoundingClientRect().top;
        more.click();
        await settle();
        check(
          Math.abs(message.getBoundingClientRect().top - top) < 1,
          `Read more moved the message ${where} (${top} → ${message.getBoundingClientRect().top})`,
        );
        check(
          body.textContent?.includes(`End of ${fullId}.`) === true,
          `Read more should show the whole message in place ${where}`,
        );
        const less = message.querySelector<HTMLButtonElement>(
          ".agent-history-chat-expand",
        )!;
        check(
          less.textContent?.trim() === "Show less" &&
            less.getAttribute("aria-expanded") === "true",
          `An open message should offer Show less ${where} (${less.textContent})`,
        );
        // Read to the end, then close it: the message is back in view.
        less.scrollIntoView({ block: "end" });
        list.dispatchEvent(new Event("scroll"));
        await settle();
        less.click();
        await settle();
        const after = message.getBoundingClientRect();
        const view = list.getBoundingClientRect();
        check(
          !body.textContent?.includes(`End of ${fullId}.`) &&
            after.top >= view.top - 1 &&
            after.top < view.bottom,
          `Show less should shorten the message and keep it in view ${where} (top ${after.top}, list ${view.top}–${view.bottom})`,
        );
      }

      flushSync(() => root.render(null));
      await settle();
    }
  } finally {
    root.unmount();
    container.remove();
  }
}

run()
  .catch((error) => failures.push(String(error)))
  .finally(() =>
    fetch("/result", { method: "POST", body: JSON.stringify(failures) }),
  );
