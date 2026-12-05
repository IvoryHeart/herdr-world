import {
  CHAT_WINDOW,
  mountChatWindow,
} from "../../../components/chatWindow.fixture";
import "../../../styles/tokens.css";
import "../../../styles/base.css";
import "../../../styles/vendor.css";

/*
 * The chat-frame page (#1741): the real AgentChat over a full 200-entry
 * history window, on the browser's own clock, for the frame budget in
 * ChatFrameBudget.browser.test.ts. `chatFrame.append()` adds one assistant
 * message and reports the long animation frames (LoAF, 50 ms and over) from
 * the append until the message is shown and a few frames have passed.
 */

type LongFrame = {
  /** performance.now() when the frame began. */
  start: number;
  duration: number;
  blocking: number;
  /** Style and layout script forced, summed over the frame's scripts. */
  forced: number;
  scripts: string[];
};

type LoafScript = {
  invoker: string;
  duration: number;
  forcedStyleAndLayoutDuration: number;
};

const container = document.createElement("div");
container.style.cssText =
  "display:flex;flex-direction:column;height:700px;width:900px";
document.body.append(container);
const chat = mountChatWindow(container);

const frame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const messages = () =>
  container.querySelectorAll(".agent-history-chat-message");
const shows = (mark: string) =>
  Array.from(messages()).some((row) => row.textContent?.includes(mark));
/** Frames after the change shows: its lazy work and LoAF reports land. */
const SETTLE_FRAMES = 10;

async function ready() {
  while (messages().length < CHAT_WINDOW) await frame();
  for (let i = 0; i < SETTLE_FRAMES; i++) await frame();
  return messages().length;
}

async function append() {
  const frames: LongFrame[] = [];
  const take = (entries: PerformanceEntryList) => {
    for (const entry of entries as unknown as (PerformanceEntry & {
      blockingDuration: number;
      scripts: LoafScript[];
    })[])
      frames.push({
        start: entry.startTime,
        duration: Math.round(entry.duration),
        blocking: Math.round(entry.blockingDuration),
        forced: Math.round(
          entry.scripts.reduce(
            (sum, script) => sum + script.forcedStyleAndLayoutDuration,
            0,
          ),
        ),
        scripts: entry.scripts.map(
          (script) => `${script.invoker} ${Math.round(script.duration)} ms`,
        ),
      });
  };
  const observer = new PerformanceObserver((list) => take(list.getEntries()));
  observer.observe({ type: "long-animation-frame" });
  const started = performance.now();
  const mark = chat.append();
  let waited = 0;
  while (!shows(mark)) {
    await frame();
    waited += 1;
  }
  const shown = Math.round(performance.now() - started);
  for (let i = 0; i < SETTLE_FRAMES; i++) await frame();
  take(observer.takeRecords());
  observer.disconnect();
  return { shown, frames: waited, rows: messages().length, long: frames };
}

Object.assign(window, { chatFrame: { ready: ready(), append } });
