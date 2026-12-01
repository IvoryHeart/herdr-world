import { worldAct } from "../../../shared/worldActions";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Info, RefreshCw, Trash2 } from "lucide-react";
import {
  normalizeTerminalSubmitKey,
  setTerminalSubmitKey,
  TERMINAL_SUBMIT_KEYS,
  useTerminalSubmitKey,
} from "../terminalSubmitKey";
import { AgentIcon } from "./AgentIcon";
import { ThemedSelect } from "./ThemedSelect";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import {
  connectionClientScopeKey,
  useConnectionClient,
  useConnectionReady,
} from "../useConnectionClient";
import { useStoreSelector } from "../store";
import { focusIfUnchanged } from "./dialogFocus";
import {
  useWorldIntegrations,
  WorldIntegrationRow,
} from "./WorldIntegrationRow";
import { worldHarnessFor, type WorldIntegration } from "../worldIntegrations";
import { matchesTerms, searchTerms } from "../integrations";
import "./AgentIntegrationsSettings.css";

import {
  lacksIntegrationManagement,
  parseAgentIntegrations,
  type AgentIntegration,
} from "../agentIntegrations";
export {
  parseAgentIntegrations,
  type AgentIntegration,
} from "../agentIntegrations";

const SUBMIT_KEY_OPTIONS = TERMINAL_SUBMIT_KEYS.map(({ value, label }) => ({
  value,
  label,
}));

// The key composer and chat messages end with in this agent's panes, kept in
// this browser: a modified key only submits where the agent binds it.
function AgentSubmitKey({ agent, label }: { agent: string; label: string }) {
  const value = useTerminalSubmitKey(agent);
  return (
    <span className="agent-integrations-submit-key">
      Submit key
      <ThemedSelect
        aria-label={`${label} submit key`}
        title="Key sent after composer and chat messages to this agent"
        value={value}
        options={SUBMIT_KEY_OPTIONS}
        onChange={(next) =>
          setTerminalSubmitKey(agent, normalizeTerminalSubmitKey(next))
        }
      />
    </span>
  );
}

type IntegrationChangeOutcome = { messages: string[]; error: string | null };

// A submitted RPC outlives its settings view. Keep its outcome until a view
// on the same connection lease displays it, even if it settles while unmounted.
const pendingChanges = new Map<string, Promise<IntegrationChangeOutcome>>();

const stateLabels = {
  not_installed: "Ready to install",
  current: "Up to date",
  outdated: "Update available",
};

const INTEGRATION_DESCRIPTION =
  "Changes apply to the Herdr server user's configuration, shared across its sessions. " +
  "Integrations do not install agent applications. Start a new agent session after installation if reporting has not started. " +
  "Versions refer to Herdr integration scripts, not agent applications. Missing API versions are supplemented by `herdr integration status` on the selected server's machine when the CLI matches the running Herdr version and integration state. " +
  "The bridge or SSH account must use the same agent configuration as the Herdr server. Unavailable version information stays unknown. " +
  "Available versions are bundled with that server, not checked online.";

/**
 * How many agents the list shows (`listed`: detected or carrying World's
 * skill) and whether anything, even an undetected agent, matches the search.
 */
export type AgentMatches = { listed: number; any: boolean };

export function AgentIntegrationsSettings({
  connectionLabel,
  sshDestination,
  query = "",
  onMatches,
}: {
  connectionLabel: string;
  sshDestination?: string;
  /** Integrations search: only agents whose name or state match are listed. */
  query?: string;
  /** What the list shows for the search; null while it is loading. */
  onMatches?: (matches: AgentMatches | null) => void;
}) {
  const client = useConnectionClient();
  const scope = connectionClientScopeKey(
    client,
    client.serverRuntimeGeneration,
  );
  // World restarts and runtime replacements briefly leave this client stale;
  // the hook captures a current one once World's catalog is back.
  const ready = useConnectionReady(client);
  const waiting = useStoreSelector((s) =>
    s.status !== "connected" || !s.catalogueReady
      ? "Reconnecting to World..."
      : s.connections.find((c) => c.id === client.connectionId)?.state !==
          "ready"
        ? "Waiting for Herdr on this host..."
        : null,
  );
  const [items, setItems] = useState<AgentIntegration[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<string[]>([]);
  const mounted = useRef(false);
  const sequence = useRef(0);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const destination = sshDestination
    ? `${connectionLabel} (${sshDestination})`
    : connectionLabel;
  // World's skill rows cover World's own host; SSH hosts are a later slice.
  const labelFor = (harness: string) =>
    items?.find((item) => worldHarnessFor(item.target) === harness)?.label ??
    harness;
  const world = useWorldIntegrations(
    !sshDestination && ready,
    labelFor,
    client,
  );
  const worldRow = (harness: string) =>
    world.items?.find((item) => item.harness === harness);

  const load = useCallback(async () => {
    const request = ++sequence.current;
    setLoading(true);
    setError(null);
    const operation = pendingChanges.get(scope);
    let outcome: IntegrationChangeOutcome | undefined;
    try {
      outcome = await operation;
      if (
        !mounted.current ||
        !client.isCurrent() ||
        request !== sequence.current
      )
        return;
      const integrations = parseAgentIntegrations(
        await client.call("integration.list"),
      );
      if (
        mounted.current &&
        client.isCurrent() &&
        request === sequence.current
      ) {
        setItems(integrations);
        if (outcome?.messages) setMessages(outcome.messages);
        if (outcome?.error) setError(outcome.error);
      }
    } catch (e) {
      if (mounted.current && request === sequence.current) {
        setItems(null);
        // A stale client is shown as reconnecting, not as a failure.
        setError(
          !client.isCurrent()
            ? null
            : [
                outcome?.error,
                `Could not load integrations: ${(e as Error).message}`,
              ]
                .filter(Boolean)
                .join(" "),
        );
      }
    } finally {
      if (mounted.current && request === sequence.current) {
        if (!client.isCurrent()) {
          setItems(null);
          setError(null);
        } else if (outcome) {
          setMessages(outcome.messages);
          if (pendingChanges.get(scope) === operation)
            pendingChanges.delete(scope);
        }
        setLoading(false);
      }
    }
  }, [client, scope]);

  useEffect(() => {
    mounted.current = true;
    // Also reload when the same client becomes current again.
    if (ready) void load();
    else setLoading(false);
    return () => {
      mounted.current = false;
    };
  }, [load, ready]);

  const change = async (
    item: AgentIntegration,
    action: "install" | "uninstall",
  ) => {
    if (
      pendingChanges.has(scope) ||
      loading ||
      !client.isCurrent() ||
      (action === "install" && !item.available)
    )
      return;
    const verb =
      action === "uninstall"
        ? "Uninstall"
        : item.state === "outdated"
          ? "Update"
          : "Install";
    if (
      !window.confirm(
        `${verb} the ${item.label} integration on ${destination}?\n\n` +
          "This changes the Herdr server user's agent configuration, shared across its sessions. " +
          "It does not install or uninstall the agent application. " +
          "Existing agent sessions may need to be restarted for the change to take effect.",
      ) ||
      !client.isCurrent()
    )
      return;
    const source = document.activeElement;
    const operation: Promise<IntegrationChangeOutcome> = client
      .call(
        "world.act",
        worldAct(`integration.${action}`, { target: item.target }),
      )
      .then((result) => {
        if (
          result?.target !== item.target ||
          !Array.isArray(result?.details?.messages) ||
          !result.details.messages.every(
            (message: unknown) => typeof message === "string",
          )
        )
          throw new Error("Invalid integration result received from Herdr.");
        return {
          messages: [
            `${verb} completed for ${item.label}.`,
            ...result.details.messages,
          ],
          error: null,
        };
      })
      .catch((e: Error) => ({
        messages: [],
        error: `${verb} could not be confirmed: ${e.message} Refresh status before trying again.`,
      }));
    pendingChanges.set(scope, operation);
    void operation.then(() => {
      if (!client.isCurrent() && pendingChanges.get(scope) === operation)
        pendingChanges.delete(scope);
    });
    setBusy(item.target);
    setError(null);
    setMessages([]);
    try {
      const outcome = await operation;
      if (!mounted.current || !client.isCurrent()) return;
      if (pendingChanges.get(scope) === operation) pendingChanges.delete(scope);
      if (outcome.error) {
        setItems(null);
        setError(outcome.error);
      } else {
        setMessages(outcome.messages);
        await load();
      }
    } finally {
      if (mounted.current && client.isCurrent()) {
        setBusy(null);
        window.requestAnimationFrame(() => {
          if (mounted.current && client.isCurrent())
            focusIfUnchanged(refreshButton.current, source);
        });
      }
    }
  };

  const disabled = loading || busy !== null || !client.isCurrent();
  const terms = searchTerms(query);
  const matching = (items ?? []).filter((item) =>
    matchesTerms(terms, [
      item.label,
      item.target,
      item.available || item.state !== "not_installed"
        ? stateLabels[item.state]
        : "Agent not detected",
    ]),
  );
  const visible = matching
    .filter((item) => item.available || item.state !== "not_installed")
    .sort((a, b) => {
      const rank = { outdated: 0, current: 1, not_installed: 2 };
      return rank[a.state] - rank[b.state];
    });
  const unavailable = matching.filter(
    (item) => !item.available && item.state === "not_installed",
  );
  const worldDisabled = world.busy !== null || !ready;
  const renderWorld = (row: WorldIntegration | undefined) =>
    row ? (
      <WorldIntegrationRow
        item={row}
        label={labelFor}
        disabled={worldDisabled}
        onChange={(item, action) => void world.change(item, action)}
      />
    ) : null;
  // World harnesses Herdr did not report (or all, when Herdr's list failed).
  const worldOnly = loading
    ? []
    : (world.items ?? []).filter(
        (row) =>
          !items?.some(
            (item) => worldHarnessFor(item.target) === row.harness,
          ) && matchesTerms(terms, [row.harness]),
      );
  const matchesListed = visible.length + worldOnly.length;
  const matchesAny = matchesListed + unavailable.length > 0;
  const known = !loading && items !== null;
  useEffect(() => {
    onMatches?.(known ? { listed: matchesListed, any: matchesAny } : null);
  }, [onMatches, known, matchesListed, matchesAny]);
  const renderList = (list: AgentIntegration[]) => (
    <ul className="agent-integrations-list">
      {list.map((item) => (
        <li key={item.target} data-state={item.state}>
          <AgentIcon agent={item.target} />
          <div className="agent-integrations-copy">
            <strong>{item.label}</strong>
            <div className="agent-integrations-meta">
              {item.state !== "not_installed" ? (
                <span className="agent-integrations-version">
                  <span
                    title={
                      item.installed_version === undefined
                        ? "Version metadata is unavailable from the server API and CLI. Run `herdr integration status` on the server using the bridge or SSH account to inspect it."
                        : "Installed integration version"
                    }
                  >
                    {item.installed_version === undefined
                      ? "Version unavailable"
                      : `v${item.installed_version}`}
                  </span>
                  {item.state === "outdated" &&
                  item.available_version !== undefined ? (
                    <>
                      <ArrowRight size={12} aria-label="update to" />
                      <span title="Available integration version">
                        v{item.available_version}
                      </span>
                    </>
                  ) : null}
                </span>
              ) : null}
              <span
                className="agent-integrations-badge"
                data-state={item.state}
              >
                {!item.available && item.state === "not_installed"
                  ? "Agent not detected"
                  : stateLabels[item.state]}
              </span>
            </div>
            <AgentSubmitKey agent={item.target} label={item.label} />
            {!item.available && item.state !== "not_installed" ? (
              <span
                className="agent-integrations-missing"
                title={`Command not found: ${item.command}`}
              >
                Agent not on PATH
              </span>
            ) : null}
          </div>
          <div className="agent-integrations-actions">
            {item.state !== "current" ? (
              <button
                type="button"
                className={
                  item.state === "outdated" ? "agent-integrations-update" : ""
                }
                aria-label={`${item.state === "outdated" ? "Update" : "Install"} ${item.label} integration`}
                aria-disabled={disabled || !item.available}
                title={
                  !item.available
                    ? `Command not found: ${item.command}`
                    : undefined
                }
                onClick={() => void change(item, "install")}
              >
                {item.state === "outdated" ? "Update" : "Install"}
              </button>
            ) : null}
            {item.state !== "not_installed" ? (
              <button
                type="button"
                className="agent-integrations-icon-button agent-integrations-uninstall"
                aria-label={`Uninstall ${item.label} integration`}
                title={`Uninstall ${item.label} integration`}
                aria-disabled={disabled}
                onClick={() => void change(item, "uninstall")}
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            ) : null}
          </div>
          {renderWorld(worldRow(worldHarnessFor(item.target)))}
        </li>
      ))}
    </ul>
  );
  return (
    <div className="agent-integrations-settings">
      <div className="agent-integrations-toolbar">
        <div className="agent-integrations-heading">
          <strong>{destination}</strong>
          <span>Agent integrations</span>
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="agent-integrations-icon-button"
              aria-label="About agent integrations"
              title="About agent integrations"
            >
              <Info size={16} aria-hidden="true" />
            </button>
          </PopoverTrigger>
          <PopoverContent
            className="configuration-help-content"
            aria-label="About agent integrations"
            collisionPadding={12}
          >
            {INTEGRATION_DESCRIPTION}
          </PopoverContent>
        </Popover>
        <button
          ref={refreshButton}
          type="button"
          className="agent-integrations-icon-button"
          aria-label="Refresh integrations"
          title="Refresh integrations"
          aria-disabled={disabled}
          onClick={() => {
            if (!pendingChanges.has(scope) && !disabled) {
              void load();
              void world.load();
            }
          }}
        >
          <RefreshCw size={16} aria-hidden="true" />
        </button>
      </div>
      <div role="status" className="agent-integrations-status">
        {busy
          ? "Applying integration change..."
          : !ready && waiting
            ? waiting
            : loading
              ? "Loading integrations..."
              : null}
        {messages.map((message, index) => (
          <div key={index}>{message}</div>
        ))}
      </div>
      {!ready ? (
        waiting ? null : (
          <div className="configuration-error" role="alert">
            <span>Settings lost track of World's connection.</span>{" "}
            <button type="button" onClick={() => window.location.reload()}>
              Reload
            </button>
          </div>
        )
      ) : error ? (
        <div className="configuration-error" role="alert">
          <span>
            {error}
            {lacksIntegrationManagement(error)
              ? " This Herdr server does not support integration management; update Herdr."
              : ""}
          </span>
        </div>
      ) : null}
      {world.busy || (ready && (world.message || world.error)) ? (
        <div
          role={world.error ? "alert" : "status"}
          className={
            world.error ? "configuration-error" : "agent-integrations-status"
          }
        >
          {world.busy
            ? "Applying World skill change..."
            : (world.error ?? world.message)}
        </div>
      ) : null}
      {sshDestination ? (
        <p className="configuration-scope">
          World skill rows are available for the local host only.
        </p>
      ) : null}
      {items?.length === 0 ? (
        <p className="configuration-scope">
          No agent integrations reported by Herdr.
        </p>
      ) : null}
      {terms.length &&
      !loading &&
      items?.length &&
      !visible.length &&
      !unavailable.length &&
      !worldOnly.length ? (
        <p className="configuration-scope">
          No agent matches “{query.trim()}”.
        </p>
      ) : null}
      {visible.length > 0 ? renderList(visible) : null}
      {unavailable.length > 0 ? (
        <details className="agent-integrations-unavailable">
          <summary>
            Other agents <span>{unavailable.length}</span>
          </summary>
          {renderList(unavailable)}
        </details>
      ) : null}
      {worldOnly.length > 0 ? (
        <ul
          className="agent-integrations-list agent-integrations-world-only"
          aria-label="World skills for harnesses Herdr did not list"
        >
          {worldOnly.map((row) => (
            <li key={row.harness} data-state={row.state}>
              <AgentIcon agent={row.harness} />
              <div className="agent-integrations-copy">
                <strong>{row.harness}</strong>
              </div>
              <div />
              {renderWorld(row)}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
