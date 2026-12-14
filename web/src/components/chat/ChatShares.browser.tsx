import { createRoot } from "react-dom/client";
import type { WorldShare } from "../../../../shared/worldShares";
import { observeCondition } from "../../world/testing/browserEvents";
import { useChatShareCards } from "./ChatShares";
import "../../styles/tokens.css";
import "../../styles/base.css";

/**
 * Chat's shared-file cards (#1837) as one agent's conversation shows them:
 * a captioned picture and PDF from one `share`, a download and an expired
 * picture. The test server serves the copies; the page reports what the
 * owner would see at this window's width.
 */
const base = {
  agent_id: "a-1",
  caption: null,
  by: "agent",
  expires_at: Number.MAX_SAFE_INTEGER,
} as const;
const shares: WorldShare[] = [
  {
    ...base,
    id: "share-aaaaaaaaaaaaaaaaaaaa",
    name: "before-vs-after.svg",
    size: 2400,
    type: "image/svg+xml",
    kind: "image",
    caption: "Before vs after",
    shared_at: 3000,
  },
  {
    ...base,
    id: "share-bbbbbbbbbbbbbbbbbbbb",
    name: "release-report-with-a-long-name-for-small-screens.pdf",
    size: 48_000,
    type: "application/pdf",
    kind: "pdf",
    caption: "Before vs after",
    shared_at: 3000,
  },
  {
    ...base,
    id: "share-cccccccccccccccccccc",
    name: "usage.csv",
    size: 900,
    type: "text/csv; charset=utf-8",
    kind: "file",
    shared_at: 2000,
  },
  {
    ...base,
    id: "share-dddddddddddddddddddd",
    name: "old-shot.png",
    size: 100,
    type: "image/png",
    kind: "image",
    shared_at: 1000,
    expires_at: 0,
  },
];

function Page() {
  const { cards, viewer } = useChatShareCards(shares);
  return (
    <main style={{ padding: 8 }}>
      {cards.map((card) => (
        <div key={card.key} data-at={card.at}>
          {card.node}
        </div>
      ))}
      {viewer}
    </main>
  );
}

const report = (value: unknown) =>
  fetch("/result", { method: "POST", body: JSON.stringify(value) });
/** The element once it exists: observed through DOM work and frames. */
const until = async <T,>(read: () => T | null | undefined, what: string) => {
  await observeCondition(() => !!read(), `timed out waiting for ${what}`);
  return read() as T;
};
const $ = <T extends Element>(selector: string) =>
  document.querySelector<T>(selector);

async function run() {
  createRoot(document.getElementById("root")!).render(<Page />);
  const inline = await until(
    () => $<HTMLImageElement>(".chat-share-image img"),
    "the inline picture",
  );
  await inline.decode();
  const card = $(".chat-share")!.getBoundingClientRect();
  const targets = [
    ...document.querySelectorAll<HTMLElement>(
      ".chat-share-action, .chat-share-image > button",
    ),
  ].map((element) => element.getBoundingClientRect());
  const caption = $(".chat-share-caption")?.textContent;
  const groups = document.querySelectorAll(".chat-share").length;
  const download = $<HTMLAnchorElement>(
    '[aria-label="Download usage.csv"]',
  )?.getAttribute("href");
  const expired = $('[data-share-state="expired"]')?.textContent ?? "";
  const inlineBox = inline.getBoundingClientRect();
  const result = {
    width: innerWidth,
    groups,
    caption,
    inlineLoaded: inline.naturalWidth > 0,
    inlineFits: inlineBox.width <= card.width && inlineBox.width > 0,
    noSideScroll: document.documentElement.scrollWidth <= innerWidth,
    smallestTarget: Math.min(
      ...targets.map((box) => Math.min(box.width, box.height)),
    ),
    download,
    expired: expired.includes("Expired"),
    viewer: {} as Record<string, unknown>,
  };
  // Tap the picture: it opens full size over the conversation.
  $<HTMLButtonElement>(".chat-share-image > button")!.click();
  const full = await until(
    () => $<HTMLImageElement>(".chat-share-viewer img"),
    "the full-size picture",
  );
  await full.decode();
  const box = full.getBoundingClientRect();
  result.viewer = {
    natural: full.naturalWidth,
    fits: box.width <= innerWidth && box.height <= innerHeight,
    // As wide as the screen allows (a phone) or the picture itself.
    fullWidth:
      box.width >=
      Math.min(innerWidth - 16, 1200, (innerHeight - 80) * 1.5) - 1,
    focused: document.activeElement?.getAttribute("aria-label"),
  };
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  await until(() => !$(".chat-share-viewer") || null, "Escape to close");
  // The PDF opens in the same viewer, and its close button closes it.
  [...document.querySelectorAll<HTMLButtonElement>(".chat-share-action")]
    .find((button) => button.textContent === "Open")!
    .click();
  const frame = await until(
    () => $<HTMLIFrameElement>(".chat-share-viewer iframe"),
    "the PDF viewer",
  );
  result.viewer.pdf = {
    src: frame.getAttribute("src"),
    sandboxed: frame.hasAttribute("sandbox"),
  };
  $<HTMLButtonElement>('.chat-share-viewer [aria-label="Close"]')!.click();
  await until(() => !$(".chat-share-viewer") || null, "Close to close");
  await report(result);
}

run().catch((error) => report({ error: String(error) }));
