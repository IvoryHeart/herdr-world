// Fixture for TellUs.quick.browser.test.ts: "Using World? Tell us" in Help
// and the Town Master's What's new, the Discord first and Discussions second,
// its dismissal and that it sends nothing.
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { HELP_ENTRIES } from "../help/entries";
import { HelpPanel } from "../help/HelpPanel";
import { TownMasterGreetingCard } from "../features/town-master/TownMasterCard";
import { worldLocalStorage } from "../browserStorage";
import { DISCORD_INVITE, TELL_US_URL } from "../settings/publicLinks";
import "../styles/tokens.css";
import "../styles/base.css";

// Anything the page sends besides its result counts as data sent.
const nativeFetch = window.fetch.bind(window);
const report = (body: unknown) =>
  nativeFetch("/result", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const sent: string[] = [];
window.fetch = ((input: RequestInfo | URL) => {
  sent.push(`fetch ${String(input)}`);
  return Promise.reject(new Error("no requests expected"));
}) as typeof fetch;
navigator.sendBeacon = (url: string | URL) => {
  sent.push(`beacon ${String(url)}`);
  return false;
};
const open = XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open = function (
  this: XMLHttpRequest,
  ...args: Parameters<typeof open>
) {
  sent.push(`xhr ${String(args[1])}`);
  return open.apply(this, args);
} as typeof open;

worldLocalStorage.removeItem("help.tellUsDismissed");

let roots: Root[] = [];
function mount() {
  const help = document.createElement("div");
  const greeting = document.createElement("div");
  document.body.append(help, greeting);
  roots = [createRoot(help), createRoot(greeting)];
  flushSync(() => {
    roots[0]!.render(
      <HelpPanel
        tab="new"
        mobile={false}
        missing={null}
        onTab={() => {}}
        onTry={() => {}}
        onClose={() => {}}
      />,
    );
    roots[1]!.render(
      <div data-testid="greeting">
        <TownMasterGreetingCard
          mobile={false}
          hello="Hello!"
          lines={[]}
          update={null}
          whatsNew={{ kind: "new", entries: HELP_ENTRIES.slice(0, 2) }}
          onStart
          onClose={() => {}}
          onLine={() => {}}
          onUpdate={() => {}}
          onStartChange={() => {}}
        />
      </div>,
    );
  });
}
function unmount() {
  for (const root of roots) flushSync(() => root.unmount());
  document.body.replaceChildren();
}

function links() {
  const shown = (place: Element | null) => {
    const anchors = Array.from(place?.querySelectorAll("a") ?? []);
    if (!place || anchors.length === 0) return null;
    return {
      text: place.querySelector(".help-tell-us-text")?.textContent ?? null,
      links: anchors.map((link) => {
        const box = link.getBoundingClientRect();
        return {
          name: link.getAttribute("aria-label"),
          to:
            link.href === DISCORD_INVITE
              ? "discord"
              : link.href === TELL_US_URL
                ? "discussions"
                : link.href,
          newTab: link.target === "_blank",
          noOpener: link.rel.includes("noopener"),
          visible: box.width > 0 && box.height > 0,
        };
      }),
    };
  };
  const inHelp = document.querySelector(".help-panel .help-tell-us");
  const entries = document.querySelector(".help-panel .help-panel-entries");
  return {
    help: shown(inHelp),
    // What's new leads with it, above the entries.
    helpLeads:
      !!inHelp &&
      !!entries &&
      !!(
        inHelp.compareDocumentPosition(entries) &
        Node.DOCUMENT_POSITION_FOLLOWING
      ),
    news: shown(
      document.querySelector(".town-master-greeting-news .help-tell-us"),
    ),
  };
}

try {
  mount();
  const before = links();
  const dismiss = document.querySelector<HTMLButtonElement>(
    ".town-master-greeting-news .help-tell-us button",
  );
  flushSync(() => dismiss?.click());
  const afterDismiss = links();
  const stored = worldLocalStorage.getItem("help.tellUsDismissed");
  // A later visit in this browser.
  unmount();
  mount();
  const nextVisit = links();
  void report({
    before,
    dismissLabel: dismiss?.getAttribute("aria-label") ?? null,
    afterDismiss,
    stored,
    nextVisit,
    sent,
  });
} catch (error) {
  void report({ error: String(error) });
}
