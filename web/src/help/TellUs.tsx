import { useSyncExternalStore } from "react";
import { subscribeLocalStorage, worldLocalStorage } from "../browserStorage";
import { CloseButton } from "../components/CloseButton";
import { TELL_US_URL } from "../settings/publicLinks";
import "./TellUs.css";

/**
 * "Using World? Tell us": a link to the discussion where people say what they
 * use World for, in Help and in the Town Master's What's new. It sends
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
      <a href={TELL_US_URL} target="_blank" rel="noopener noreferrer">
        Tell us you use World ›
      </a>
      <CloseButton
        variant="toast"
        label="Dismiss Tell us you use World"
        title="Dismiss"
        onClick={dismissTellUs}
      />
    </p>
  );
}
