import { useSyncExternalStore } from "react";
import { subscribeLocalStorage, worldLocalStorage } from "../browserStorage";
import { CloseButton } from "../components/CloseButton";
import { DISCORD_INVITE, TELL_US_URL } from "../settings/publicLinks";
import "./TellUs.css";

/**
 * "Using World? Tell us": where people say what they use World for, the
 * community Discord first and the Show and tell discussions second (#1998),
 * in Help (atop What's new, at the foot of the other tabs) and in the Town
 * Master's What's new; the Menu's help and community group offers both
 * destinations as well (ShortMenu.tsx). It sends
 * nothing and blocks nothing; it shows until dismissed in this browser
 * (`help.tellUsDismissed`, listed in server/src/storage/catalog.ts), and a
 * dismissal hides every copy at once, in other windows too.
 */
const DISMISSED = "help.tellUsDismissed";
const listeners = new Set<() => void>();
// The dismissal when storage refuses it, for this page.
let pageDismissed = false;

function tellUsDismissed() {
  return pageDismissed || worldLocalStorage.getItem(DISMISSED) === "1";
}

function dismissTellUs() {
  try {
    worldLocalStorage.setItem(DISMISSED, "1");
  } catch {
    pageDismissed = true;
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const unsubscribe = subscribeLocalStorage((key) => {
    if (key === null || key === DISMISSED) listener();
  });
  return () => {
    listeners.delete(listener);
    unsubscribe();
  };
}

export function TellUs({ className }: { className?: string }) {
  const dismissed = useSyncExternalStore(
    subscribe,
    tellUsDismissed,
    () => true,
  );
  if (dismissed) return null;
  return (
    <p className={`help-tell-us${className ? ` ${className}` : ""}`}>
      <span className="help-tell-us-text">
        Using World? Tell us on{" "}
        <a
          href={DISCORD_INVITE}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Tell us on Discord"
        >
          Discord
        </a>{" "}
        or in{" "}
        <a
          href={TELL_US_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Tell us in Discussions"
        >
          Discussions
        </a>
      </span>
      <CloseButton
        variant="toast"
        label="Dismiss Tell us you use World"
        title="Dismiss"
        onClick={dismissTellUs}
      />
    </p>
  );
}
