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
