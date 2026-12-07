import { clock } from "../world/testing/installTestClock";
import { presentTestFrame } from "../world/testing/testClock";
import { createRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { AgentHistoryChat } from "./AgentHistoryChat";
import type { HistoryEntry } from "./agentHistory";
import { groupHistoryChatItems } from "./agentHistoryView";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/vendor.css";
import "./AgentHistoryDrawer.css";

// Chat following the conversation (#1719). Every view that shows Chat (the
// agent window, Desk, Board, the History drawer, Apartments) renders this one
// list, so its follow rule is checked here once, at phone and desktop widths.

const failures: string[] = [];
function check(condition: boolean, message: string) {
  if (!condition) failures.push(message);
}

let second = 0;
const at = () => new Date(Date.UTC(2026, 11, 4, 9, 0, second++)).toISOString();
const say = (
  id: string,
  role: "user" | "assistant",
  text: string,
): HistoryEntry => ({ id, role, kind: "message", text, sent_at: at() });
const tool = (
  call: string,
  kind: "tool_call" | "tool_result",
): HistoryEntry => ({
  id: `${call}-${kind}`,
  role: "tool",
  kind,
  tool_name: "Bash",
  source_call_id: call,
  text: kind === "tool_call" ? "bun run test web/src" : "12 pass",
  sent_at: at(),
});

/** An image that lays out only once it loads, after the list scrolled. */
const screenshot = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="240"><rect width="400" height="240" fill="#6a8"/></svg>',
)}`;

/**
 * Content that lays out after the list scrolled to it, in its own commit
 * that leaves the messages alone: late markdown, a diagram, an ask card or
 * artefact list, a tool block's payload.
 */
let lateHeight = 0;
let setLate: (height: number) => void = () => {};
function Late() {
  const [height, setHeight] = useState(lateHeight);
  setLate = (next) => {
    lateHeight = next;
    flushSync(() => setHeight(next));
  };
  return <div className="late-content" style={{ height }} />;
}

const gap = (list: HTMLElement) =>
  list.scrollHeight - list.scrollTop - list.clientHeight;
/** The newest content's last line sits at the list's bottom edge. */
function newestShown(list: HTMLElement) {
  const content = list.querySelector(".agent-history-chat-content")!;
  const last = content.lastElementChild!.getBoundingClientRect();
  return (
    last.bottom <= list.getBoundingClientRect().bottom + 1 && gap(list) < 2
  );
}

async function run() {
  const container = document.createElement("div");
  container.style.cssText = "display:flex;flex-direction:column;height:520px";
  document.body.append(container);
  const root = createRoot(container);
  const listRef = createRef<HTMLDivElement>();
  const contentRef = createRef<HTMLDivElement>();
  const images = new Map<string, readonly string[]>();
  // As in the views, the items change only when the messages do.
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
            onOpen={() => {}}
            attachedImages={images}
            after={<Late />}
          />
        </div>,
      ),
    );
  const settle = async () => {
    await presentTestFrame(clock);
    await presentTestFrame(clock);
  };
  /**
   * The list's scroll event comes a frame after the scroll that caused it;
   * content that grows in between is there when Chat reads the event. This
   * capture listener runs just before Chat's own.
   */
  const growBeforeScrollEvent = (height: number) =>
    listRef.current!.addEventListener(
      "scroll",
      () => setLate(lateHeight + height),
      { capture: true, once: true },
    );
  try {
    for (const width of [390, 1300]) {
      container.style.width = `${width}px`;
      const where = `at ${width}px`;
      lateHeight = 0;
      let entries = Array.from({ length: 40 }, (_, index) =>
        say(
          `${width}-${index}`,
          index % 2 ? "assistant" : "user",
          `Message ${index}: the reception queue keeps the oldest waiting agent first.`,
        ),
      );
      show(entries);
      await settle();
      const list = listRef.current!;
      check(newestShown(list), `Chat should open at the newest ${where}`);

      // A new assistant message whose content finishes laying out late.
      growBeforeScrollEvent(160);
      entries = [
        ...entries,
        say(
          `${width}-reply`,
          "assistant",
          "A reply that grows after it lands.",
        ),
      ];
      show(entries);
      await settle();
      check(
        newestShown(list),
        `A message that grew after it landed left Chat ${gap(list)}px above the bottom ${where}`,
      );

      // Content that shrinks lowers the scroll position itself; growth before
      // the scroll event still keeps Chat on the newest line.
      growBeforeScrollEvent(140);
      setLate(lateHeight - 120);
      entries = [...entries, say(`${width}-short`, "user", "Short")];
      show(entries);
      await settle();
      check(
        newestShown(list),
        `Growth after a shrink left Chat ${gap(list)}px above the bottom ${where}`,
      );

      // A user message carrying an image that loads after the scroll.
      const shot = `${width}-shot`;
      images.set(shot, [screenshot]);
      entries = [
        ...entries,
        say(shot, "user", "Here is the screen [Image #1]"),
      ];
      show(entries);
      const image = Array.from(
        list.querySelectorAll<HTMLImageElement>(
          ".agent-history-chat-image img",
        ),
      ).at(-1)!;
      await image.decode();
      await settle();
      check(
        image.getBoundingClientRect().height > 100 && newestShown(list),
        `An image that loaded late left Chat ${gap(list)}px above the bottom ${where}`,
      );

      // A tool block, then its result and a payload that lays out late.
      const call = `${width}-run`;
      entries = [...entries, tool(call, "tool_call")];
      show(entries);
      growBeforeScrollEvent(120);
      entries = [...entries, tool(call, "tool_result")];
      show(entries);
      await settle();
      check(
        newestShown(list),
        `A tool block that grew late left Chat ${gap(list)}px above the bottom ${where}`,
      );

      // A long assistant message with code that finishes laying out late.
      growBeforeScrollEvent(90);
      entries = [
        ...entries,
        say(
          `${width}-code`,
          "assistant",
          `Done:\n\n\`\`\`ts\n${Array.from({ length: 12 }, (_, line) => `const line${line} = ${line};`).join("\n")}\n\`\`\``,
        ),
      ];
      show(entries);
      await settle();
      check(
        newestShown(list),
        `A code block that grew late left Chat ${gap(list)}px above the bottom ${where}`,
      );

      // A nudge up and a long message in the same frame: any scroll up is
      // the reader's, so Chat keeps their place (#1810), then follows again
      // from the very bottom.
      list.scrollTop -= 80;
      list.dispatchEvent(new Event("scroll"));
      const nudged = list.scrollTop;
      entries = [
        ...entries,
        say(`${width}-nudge`, "assistant", "New line.\n\n".repeat(30)),
      ];
      show(entries);
      await settle();
      check(
        list.scrollTop === nudged,
        `A message that landed with an 80px nudge moved the reader ${where} (${nudged} → ${list.scrollTop})`,
      );
      list.scrollTop = list.scrollHeight;
      await settle();
      check(
        newestShown(list),
        `Scrolling back to the bottom left Chat ${gap(list)}px above the bottom ${where}`,
      );

      // The reader scrolls up and a message commits before Chat reads the
      // scroll (#1741): the move is still the reader's, not undone by a pin.
      list.scrollTop -= 300;
      list.dispatchEvent(new Event("scroll"));
      const chosen = list.scrollTop;
      entries = [
        ...entries,
        say(`${width}-before-read`, "assistant", "Lands before the read."),
      ];
      show(entries);
      await settle();
      check(
        list.scrollTop === chosen &&
          list.querySelector(".agent-history-chat-jump") !== null,
        `A message that landed with a scroll up undid the reader's scroll ${where} (${chosen} → ${list.scrollTop})`,
      );
      // Scrolled back already, the reader scrolls on as a message lands.
      list.scrollTop -= 100;
      list.dispatchEvent(new Event("scroll"));
      const further = list.scrollTop;
      entries = [
        ...entries,
        say(`${width}-while-scrolling`, "assistant", "Lands mid-scroll."),
      ];
      show(entries);
      await settle();
      check(
        list.scrollTop === further,
        `A message that landed mid-scroll undid the reader's scroll ${where} (${further} → ${list.scrollTop})`,
      );

      // The reader scrolls up: new messages and late growth never move them.
      list.scrollTop -= 300;
      await settle();
      const reading = list.scrollTop;
      check(
        list.querySelector(".agent-history-chat-jump") !== null,
        `Scrolling up should leave the newest message ${where}`,
      );
      entries = [
        ...entries,
        say(`${width}-while-reading`, "assistant", "Lands while you read."),
      ];
      show(entries);
      setLate(lateHeight + 80);
      await settle();
      check(
        list.scrollTop === reading,
        `A new message moved a reader who scrolled up ${where} (${reading} → ${list.scrollTop})`,
      );

      // Older history loading at the top keeps the reader's place.
      list.scrollTop = 0;
      await settle();
      const first = () =>
        Array.from(
          contentRef.current!.querySelectorAll<HTMLElement>("[data-sequence]"),
        ).find((node) => node.textContent?.includes("Message 0:"))!;
      const firstTop = first().getBoundingClientRect().top;
      entries = [
        ...Array.from({ length: 10 }, (_, index) =>
          say(`${width}-older-${index}`, "user", `Older message ${index}.`),
        ),
        ...entries,
      ];
      show(entries);
      await settle();
      check(
        Math.abs(first().getBoundingClientRect().top - firstTop) < 2,
        `Older history moved the reader's place ${where}`,
      );

      // Jump to latest follows again.
      list
        .querySelector<HTMLButtonElement>(".agent-history-chat-jump")!
        .click();
      await settle();
      growBeforeScrollEvent(140);
      entries = [...entries, say(`${width}-after-jump`, "user", "Back again")];
      show(entries);
      await settle();
      check(
        newestShown(list),
        `Chat stopped following after Jump to latest ${where} (${gap(list)}px)`,
      );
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
