import { harnessSupports } from "../../../shared/hostHarnesses";
import { copyTextWithFeedback } from "../copyText";
import {
  harnessLabel,
  readinessNote,
  type LauncherCatalog,
} from "./agentProfiles";

/** Evidence describes the last check, not profile configuration or enablement. */
export function HarnessReadinessSummary({
  catalog,
}: {
  catalog: LauncherCatalog;
}) {
  // Every harness World lists for the host; the ones it found missing fold
  // into one line, as the University's lists do.
  const missing = catalog.readiness.filter(
    (ready) => ready.installed === false,
  );
  if (missing.length && missing.length === catalog.readiness.length)
    return <FirstAgentStep kinds={missing.map((ready) => ready.kind)} />;
  return (
    <div className="agent-launcher-note" aria-label="Harness readiness">
      <p>
        Use Check again to retry a check, or Edit profiles to review
        configuration.
      </p>
      <ul>
        {catalog.readiness
          .filter((ready) => ready.installed !== false)
          .map((ready) => (
            <li key={ready.kind}>
              {harnessLabel(ready.kind)}:{" "}
              {readinessNote(ready.kind, catalog)?.text ??
                "Installed and signed in"}
              . World harness probe ·{" "}
              {ready.probe.observed_at === null ? (
                "Time unknown"
              ) : (
                <time
                  dateTime={new Date(ready.probe.observed_at).toISOString()}
                >
                  Observed{" "}
                  {new Date(ready.probe.observed_at).toLocaleTimeString()}
                </time>
              )}
            </li>
          ))}
      </ul>
      {missing.length ? (
        <details>
          <summary>Not installed ({missing.length})</summary>
          <p>{missing.map((ready) => harnessLabel(ready.kind)).join(", ")}</p>
        </details>
      ) : null}
    </div>
  );
}

/**
 * No harness World lists for this host is installed there: one step to the
 * first agent. Every harness World supports, in its order, with how to
 * install it from World's harness registry (the install line World
 * publishes): a command to copy, its page, or its own documentation. World
 * never installs.
 */
function FirstAgentStep({ kinds }: { kinds: string[] }) {
  return (
    <div
      className="agent-launcher-note agent-launcher-first"
      aria-label="First agent"
    >
      <p>
        <b>No agent tool is installed on this host yet.</b>
      </p>
      <ol>
        <li>
          Install one of the agent tools World supports:
          <ul>
            {kinds.map((kind) => {
              const { command, url } = harnessSupports(kind).install;
              return (
                <li key={kind} data-harness={kind}>
                  <b>{harnessLabel(kind)}</b>{" "}
                  {command ? (
                    <>
                      <code>{command}</code>{" "}
                      <button
                        type="button"
                        aria-label={`Copy ${harnessLabel(kind)}'s install command`}
                        onClick={() => void copyTextWithFeedback(command)}
                      >
                        Copy
                      </button>
                    </>
                  ) : url ? (
                    <a href={url} target="_blank" rel="noopener noreferrer">
                      {url.replace(/^https:\/\//, "")}
                    </a>
                  ) : (
                    <small>see its documentation</small>
                  )}
                </li>
              );
            })}
          </ul>
        </li>
        <li>Sign in to it: open a Terminal here and run it once.</li>
        <li>Then press Check again.</li>
      </ol>
    </div>
  );
}
