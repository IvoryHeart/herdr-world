import { useState } from "react";
import { createRoot } from "react-dom/client";
import type { WorldShare } from "../../../../shared/worldShares";
import { injectClock } from "../../clock";
import { observeCondition } from "../../world/testing/browserEvents";
import { useChatShareCards } from "./ChatShares";
import "../../styles/tokens.css";
import "../../styles/base.css";

/**
 * Chat's shared-file cards (#1837) as one agent's conversation shows them,
 * from the shares the test's World fixture publishes (`/world`): a
 * captioned picture and PDF from one `share`, a download, an expired
 * picture, a page, a picture that does not decode and one about to expire.
 * The fixture serves the copies through World's real route; the page
 * reports what the owner would see at this window's width.
 */
const ids = {
  picture: "share-aaaaaaaaaaaaaaaaaaaa",
  pdf: "share-bbbbbbbbbbbbbbbbbbbb",
  csv: "share-cccccccccccccccccccc",
  page: "share-eeeeeeeeeeeeeeeeeeee",
  broken: "share-ffffffffffffffffffff",
  soon: "share-11111111111111111111",
};

let publish: (shares: WorldShare[]) => void = () => {};

function Page({ initial }: { initial: WorldShare[] }) {
  const [shares, setShares] = useState(initial);
  publish = setShares;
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
const $ = <T extends Element>(selector: string, from: ParentNode = document) =>
  from.querySelector<T>(selector);
const card = (id: string) => $(`[data-share-ids~="${id}"]`)!;
const loaded = (frame: HTMLIFrameElement) =>
  new Promise<void>((resolve) =>
    frame.addEventListener("load", () => resolve(), { once: true }),
  );
const openButton = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>(".chat-share-file")]
    .find((row) => row.textContent?.includes(name))!
    .querySelector<HTMLButtonElement>("button")!;
const closeViewer = async () => {
  $<HTMLButtonElement>('.chat-share-viewer [aria-label="Close"]')!.click();
  await until(() => !$(".chat-share-viewer") || null, "Close to close");
};

async function run() {
  // A browser clock days ahead of World's: Chat goes by World's record.
  const skew = 10 * 24 * 60 * 60 * 1000;
  const realNow = Date.now.bind(Date);
  Date.now = () => realNow() + skew;
  injectClock({ now: () => realNow() + skew });
  // A script in a shared page must never reach World's page.
  const messages: unknown[] = [];
  addEventListener("message", (event) => messages.push(event.data));
  const initial = (await (await fetch("/world")).json()) as WorldShare[];
  createRoot(document.getElementById("root")!).render(
    <Page initial={initial} />,
  );
  const inline = await until(
    () => $<HTMLImageElement>(`[data-share-ids~="${ids.picture}"] img`),
    "the inline picture",
  );
  await inline.decode();
  const broken = await until(
    () => $('[data-share-state="unavailable"]'),
    "the picture that does not decode",
  );
  const box = card(ids.picture).getBoundingClientRect();
  const targets = [
    ...document.querySelectorAll<HTMLElement>(
      ".chat-share-action, .chat-share-image > button",
    ),
  ].map((element) => element.getBoundingClientRect());
  const inlineBox = inline.getBoundingClientRect();
  const result = {
    width: innerWidth,
    groups: document.querySelectorAll(".chat-share").length,
    caption: $(".chat-share-caption", card(ids.picture))?.textContent,
    inlineLoaded: inline.naturalWidth > 0,
    inlineFits: inlineBox.width <= box.width && inlineBox.width > 0,
    noSideScroll: document.documentElement.scrollWidth <= innerWidth,
    smallestTarget: Math.min(
      ...targets.map((one) => Math.min(one.width, one.height)),
    ),
    download: $<HTMLAnchorElement>(
      '[aria-label="Download usage.csv"]',
    )?.getAttribute("href"),
    expired: $('[data-share-state="expired"]')?.textContent?.includes(
      "Expired",
    ),
    // A live picture that does not decode is not an expired one.
    broken: {
      text: broken.textContent,
      download: $<HTMLAnchorElement>("a[download]", broken)?.getAttribute(
        "href",
      ),
      retry: !!$('[aria-label^="Retry"]', broken),
    },
    // Days of browser clock skew hide no live copy.
    liveWithSkew: document.querySelectorAll('[data-share-state="shared"]')
      .length,
    viewer: {} as Record<string, unknown>,
    page: {} as Record<string, unknown>,
    expiry: {} as Record<string, unknown>,
  };
  // Tap the picture: it opens full size over the conversation.
  $<HTMLButtonElement>(
    `[data-share-ids~="${ids.picture}"] .chat-share-image > button`,
  )!.click();
  const full = await until(
    () => $<HTMLImageElement>(".chat-share-viewer img"),
    "the full-size picture",
  );
  await full.decode();
  const fullBox = full.getBoundingClientRect();
  result.viewer = {
    natural: full.naturalWidth,
    fits: fullBox.width <= innerWidth && fullBox.height <= innerHeight,
    // As wide as the screen allows (a phone) or the picture itself.
    fullWidth:
      fullBox.width >=
      Math.min(innerWidth - 16, 1200, (innerHeight - 80) * 1.5) - 1,
    focused: document.activeElement?.getAttribute("aria-label"),
  };
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  await until(() => !$(".chat-share-viewer") || null, "Escape to close");
  // The PDF opens in the same viewer, and Chrome's PDF viewer shows it.
  openButton("release-report").click();
  const pdfFrame = await until(
    () => $<HTMLIFrameElement>(".chat-share-viewer iframe"),
    "the PDF viewer",
  );
  await loaded(pdfFrame);
  const pdfBox = pdfFrame.getBoundingClientRect();
  result.viewer.pdf = {
    src: pdfFrame.getAttribute("src"),
    // Chrome shows no PDF in a sandboxed frame.
    sandboxed: pdfFrame.hasAttribute("sandbox"),
    shown:
      // Chrome's viewer, in its own frame, reads the document.
      await (await fetch("/pdf-check", { method: "POST" })).json(),
    fits: pdfBox.width <= innerWidth && pdfBox.width >= innerWidth - 40,
  };
  await closeViewer();
  // The page opens sandboxed: its own opaque origin, no script.
  openButton("survey.html").click();
  const pageFrame = await until(
    () => $<HTMLIFrameElement>(".chat-share-viewer iframe"),
    "the page viewer",
  );
  await loaded(pageFrame);
  result.page = {
    sandbox: pageFrame.getAttribute("sandbox"),
    opaque: pageFrame.contentDocument === null,
    // The browser's own check of the frame and of the page opened alone.
    checked: await (await fetch("/page-check", { method: "POST" })).json(),
    messages,
  };
  await closeViewer();
  // A picture about to expire, open full size, when World's clock passes
  // its expiry: the same mounted Chat follows World's new record.
  $<HTMLButtonElement>(
    `[data-share-ids~="${ids.soon}"] .chat-share-image > button`,
  )!.click();
  await (
    await until(
      () => $<HTMLImageElement>(".chat-share-viewer img"),
      "the expiring picture full size",
    )
  ).decode();
  publish(
    (await (await fetch("/advance", { method: "POST" })).json()) as never,
  );
  await until(
    () => $('[data-share-state="expired"]', card(ids.soon)),
    "the card to show the expiry",
  );
  const viewer = $(".chat-share-viewer");
  result.expiry = {
    viewerOpen: !!viewer,
    viewerSays: viewer?.textContent,
    viewerActionable: !!(viewer && $("img, iframe, a[download]", viewer)),
    cardActionable: !!$("img, button, a[download]", card(ids.soon)),
  };
  await closeViewer();
  await report(result);
}

run().catch((error) => report({ error: String(error) }));
