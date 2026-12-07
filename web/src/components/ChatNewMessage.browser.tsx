import { clock } from "../world/testing/installTestClock";
import { presentTestFrame } from "../world/testing/testClock";
import { CHAT_WINDOW, mountChatWindow } from "./chatWindow.fixture";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/vendor.css";

// A new message in a full Chat window (#1741): Chat keeps its element and
// the rows of every message that did not change, re-renders none of them,
// follows the newest line, and keeps a reader's place while the window drops
// its oldest entries above them. The frame budget itself is measured in the
// performance lane (web/src/world/ChatFrameBudget.browser.test.ts).

const failures: string[] = [];
function check(condition: boolean, message: string) {
  if (!condition) failures.push(message);
}

const frame = () => presentTestFrame(clock);
/** Bounded: Chat reads the history on a pushed change, then renders it. */
async function until(condition: () => boolean) {
  for (let i = 0; i < 80 && !condition(); i++) await frame();
  await frame();
  await frame();
}

/** Markdown parses, counted to show which messages rendered again. */
let parses = 0;
const parse = DOMParser.prototype.parseFromString;
DOMParser.prototype.parseFromString = function (this: DOMParser, ...args) {
  parses += 1;
  return parse.apply(this, args);
} as typeof parse;

async function run() {
  for (const width of [390, 1300]) {
    const where = `at ${width}px`;
    const container = document.createElement("div");
    container.style.cssText = `display:flex;flex-direction:column;height:700px;width:${width}px`;
    document.body.append(container);
    const chat = mountChatWindow(container);
    try {
      const messages = () =>
        container.querySelectorAll(".agent-history-chat-message");
      await until(() => messages().length >= CHAT_WINDOW);
      check(
        messages().length === CHAT_WINDOW,
        `Chat should show the ${CHAT_WINDOW}-entry window ${where} (${messages().length})`,
      );
      const list = container.querySelector<HTMLElement>(".agent-history-chat")!;
      const content = list.querySelector<HTMLElement>(
        ".agent-history-chat-content",
      )!;
      // Rows of the conversation, without the "Load earlier messages" button.
      const messageRows = () =>
        Array.from(content.children).filter(
          (row) => !row.classList.contains("agent-history-chat-older"),
        );
      const gap = () => list.scrollHeight - list.scrollTop - list.clientHeight;
      const shows = (mark: string) =>
        Array.from(messages()).some((row) => row.textContent?.includes(mark));
      const newestShown = () => {
        const last = content.lastElementChild!.getBoundingClientRect();
        return (
          last.bottom <= list.getBoundingClientRect().bottom + 1 && gap() < 2
        );
      };
      check(newestShown(), `Chat should open at the newest message ${where}`);

      /** Appends one message and checks every unchanged row stayed as it was. */
      const appendKeepingRows = async (label: string) => {
        const rows = messageRows();
        const changes: MutationRecord[] = [];
        const observer = new MutationObserver((records) =>
          changes.push(...records),
        );
        observer.observe(content, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
        const parsed = parses;
        const mark = chat.append();
        await until(() => shows(mark));
        changes.push(...observer.takeRecords());
        observer.disconnect();
        check(shows(mark), `The new message never showed ${label} ${where}`);
        check(
          container.querySelector(".agent-history-chat") === list &&
            list.contains(content),
          `A new message replaced the Chat element ${label} ${where}`,
        );
        // Only the window's oldest rows leave (one message, and the tool
        // block after it); every other row is the same element, in the same
        // order, ahead of the new one.
        const kept = rows.filter((row) => row.isConnected);
        const dropped = rows.length - kept.length;
        const after = messageRows();
        check(
          dropped >= 1 &&
            dropped <= 2 &&
            rows.slice(dropped).every((row) => row.isConnected) &&
            kept.every((row, index) => after[index] === row),
          `A new message replaced the rows of unchanged entries ${label} ${where} (${dropped} of ${rows.length} gone)`,
        );
        // Nothing inside an unchanged row changed: only its place number.
        const keptRows = new Set<Node>(kept);
        const changed = changes.filter((change) => {
          let node: Node | null = change.target;
          while (node && node !== content && !keptRows.has(node))
            node = node.parentNode;
          if (!node || node === content) return false;
          return !(
            change.type === "attributes" &&
            change.attributeName === "data-sequence" &&
            change.target === node
          );
        });
        check(
          changed.length === 0,
          `A new message re-rendered unchanged rows ${label} ${where}: ${changed
            .slice(0, 3)
            .map(
              (change) =>
                `${change.type} ${change.attributeName ?? ""} on ${(change.target as Element).className ?? change.target.nodeName}`,
            )
            .join("; ")}`,
        );
        check(
          parses - parsed <= 1,
          `A new message re-ran the markdown of unchanged messages ${label} ${where} (${parses - parsed} parses)`,
        );
        // The minimap jumps by place number: they stay 1, 2, 3… in order.
        const places = Array.from(
          content.querySelectorAll<HTMLElement>("[data-sequence]"),
          (row) => Number(row.dataset.sequence),
        );
        check(
          places.every((place, index) => place === index + 1),
          `Place numbers out of order after a new message ${label} ${where}`,
        );
      };

      await appendKeepingRows("while following");
      check(
        newestShown(),
        `A new message left Chat ${gap()}px above the newest line ${where}`,
      );
      // The next drop takes a message and the tool block after it.
      await appendKeepingRows("dropping a tool block");
      check(
        newestShown(),
        `A new message left Chat ${gap()}px above the newest line after a tool block left ${where}`,
      );

      // Any scroll up stops following, however little (#1810): a reader a
      // few lines above the end keeps their place as new messages arrive
      // and the window drops rows above them. The very bottom follows again.
      for (const back of [30, 80]) {
        list.scrollTop = list.scrollHeight - list.clientHeight - back;
        await frame();
        await frame();
        const last = messageRows().at(-1)!;
        const lastTop = last.getBoundingClientRect().top;
        await appendKeepingRows(`${back}px above the end`);
        check(
          Math.abs(last.getBoundingClientRect().top - lastTop) < 1 &&
            list.querySelector(".agent-history-chat-jump") !== null,
          `A new message moved a reader ${back}px above the end ${where} (${lastTop} → ${last.getBoundingClientRect().top})`,
        );
        list.scrollTop = list.scrollHeight;
        await frame();
        await frame();
        await appendKeepingRows(`back at the end from ${back}px`);
        check(
          newestShown(),
          `Back at the end, a new message left Chat ${gap()}px above the newest line ${where}`,
        );
      }

      // A reader halfway up keeps their place while rows leave above them.
      list.scrollTop = Math.round(list.scrollHeight / 2);
      await frame();
      await frame();
      const reading = messageRows().find(
        (row) =>
          row.getBoundingClientRect().top >= list.getBoundingClientRect().top,
      )!;
      const readingTop = reading.getBoundingClientRect().top;
      for (const label of ["while reading", "while reading, twice"]) {
        await appendKeepingRows(label);
        check(
          reading.isConnected &&
            Math.abs(reading.getBoundingClientRect().top - readingTop) < 1,
          `A new message moved the reader's place ${label} ${where} (${readingTop} → ${reading.getBoundingClientRect().top})`,
        );
      }
      const jump = list.querySelector<HTMLButtonElement>(
        ".agent-history-chat-jump",
      );
      check(jump !== null, `Jump to latest should show while reading ${where}`);

      // Scrolling back down to the very end follows again.
      list.scrollTop = list.scrollHeight;
      await frame();
      await frame();
      await appendKeepingRows("after scrolling back to the end");
      check(
        newestShown(),
        `A new message after scrolling back to the end left Chat ${gap()}px above the newest line ${where}`,
      );

      // Clearly reading back, a screen and a half above the end, the place
      // stays.
      list.scrollTop =
        list.scrollHeight -
        list.clientHeight -
        Math.round(list.clientHeight * 1.5);
      await frame();
      await frame();
      const above = messageRows().find(
        (row) =>
          row.getBoundingClientRect().top >= list.getBoundingClientRect().top,
      )!;
      const aboveTop = above.getBoundingClientRect().top;
      await appendKeepingRows("a screen and a half above the end");
      check(
        above.isConnected &&
          Math.abs(above.getBoundingClientRect().top - aboveTop) < 1,
        `A new message moved a reader a screen and a half above the end ${where} (${aboveTop} → ${above.getBoundingClientRect().top})`,
      );

      // Jump to latest follows again.
      const back = list.querySelector<HTMLButtonElement>(
        ".agent-history-chat-jump",
      );
      check(
        back !== null,
        `Jump to latest should show a screen and a half above the end ${where}`,
      );
      back?.click();
      await frame();
      await frame();
      await appendKeepingRows("after Jump to latest");
      check(
        newestShown(),
        `Chat stopped following after Jump to latest ${where} (${gap()}px)`,
      );
    } finally {
      chat.unmount();
      container.remove();
    }
  }
}

run()
  .catch((error) => failures.push(String(error)))
  .finally(() =>
    fetch("/result", { method: "POST", body: JSON.stringify(failures) }),
  );
