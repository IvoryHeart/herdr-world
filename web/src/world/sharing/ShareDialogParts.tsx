import { TriangleAlert } from "lucide-react";
import type { ContainerEngineId } from "../../../../shared/containerEngine";
import {
  CONTAINER_ENGINE_IDS,
  CONTAINER_ENGINE_LABELS,
} from "../../../../shared/containerEngine";
import {
  CONTAINER_LIMIT_BOUNDS,
  NO_DISK_LIMIT_NOTE,
  NO_NETWORK_NOTE,
} from "../../../../shared/containerShare";
import { harnessName } from "../../../../shared/harnessLabels";
import type { HarnessListing } from "./containersReply";
import { LIMIT_FIELDS, type ShareDraft, type ShareProblems } from "./shareForm";

/**
 * The engine World uses: its one published setting, chosen here as in
 * Settings. The choice shows once World has published it.
 */
export function EngineField({
  engine,
  disabled,
  onChoose,
}: {
  engine: ContainerEngineId | null;
  disabled: boolean;
  onChoose: (engine: ContainerEngineId) => void;
}) {
  return (
    <fieldset className="form-field share-access" data-field="engine">
      <legend>Container engine</legend>
      {CONTAINER_ENGINE_IDS.map((id) => (
        <label key={id}>
          <input
            type="radio"
            name="share-engine"
            checked={engine === id}
            disabled={disabled}
            onChange={() => onChoose(id)}
          />
          {CONTAINER_ENGINE_LABELS[id]}
        </label>
      ))}
      {engine ? null : (
        <p className="share-note" role="alert">
          Choose the engine installed on this computer.
        </p>
      )}
    </fieldset>
  );
}

/** Shared account is the only mode today; per person is shown, not offered. */
export function AccessField() {
  return (
    <fieldset className="form-field share-access" data-field="access">
      <legend>Access</legend>
      <label>
        <input type="radio" name="share-access" checked readOnly />
        Shared account
      </label>
      <label>
        <input type="radio" name="share-access" disabled />
        Per person (not available yet)
      </label>
      <p className="share-warning" role="note">
        <TriangleAlert size={13} aria-hidden="true" /> Trusted teammates only.
        Everyone with a key logs in as one account: each can see and change the
        other's work, and can spend the model access of a run while it goes on.
        The token itself never enters the container.
      </p>
    </fieldset>
  );
}

export function LimitFields({
  draft,
  problems,
  onChange,
}: {
  draft: ShareDraft;
  problems: ShareProblems;
  onChange: (key: "memoryMb" | "cpus" | "pids", value: string) => void;
}) {
  return (
    <fieldset className="form-field share-limits" data-field="limits">
      <legend>Limits (optional)</legend>
      {LIMIT_FIELDS.map(({ key, draft: draftKey, label }) => {
        const { min, max, default: fallback } = CONTAINER_LIMIT_BOUNDS[key];
        const problem = problems.limits[key];
        return (
          <label key={key}>
            <span>{label}</span>
            <input
              type="text"
              inputMode="decimal"
              aria-label={label}
              aria-invalid={problem ? true : undefined}
              value={draft[draftKey]}
              placeholder={`${fallback} (${min} to ${max})`}
              onChange={(event) => onChange(draftKey, event.target.value)}
            />
            {problem ? (
              <small className="modal-error" role="alert">
                {problem}
              </small>
            ) : null}
          </label>
        );
      })}
    </fieldset>
  );
}

/** What World does not limit, said before the container starts. */
export function ReachNote() {
  return (
    <p className="share-warning" role="note" data-field="reach">
      <TriangleAlert size={13} aria-hidden="true" /> {NO_NETWORK_NOTE}{" "}
      {NO_DISK_LIMIT_NOTE}
    </p>
  );
}

export function Protections({ hardening }: { hardening: readonly string[] }) {
  if (!hardening.length) return null;
  return (
    <details className="share-protections">
      <summary>What protects your computer</summary>
      <ul>
        {hardening.map((sentence) => (
          <li key={sentence}>{sentence}</li>
        ))}
      </ul>
    </details>
  );
}

/** What each state of the registry is called. */
const SUPPORT_WORDS: Record<HarnessListing["support"]["state"], string> = {
  supported: "Supported",
  planned: "Planned",
  not_supported: "Not supported",
};

/**
 * Which agents can run in a shared container now, and for each that cannot,
 * whether it is planned or not supported and why, as the service's registry
 * says it.
 */
export function HarnessSupport({
  harnesses,
}: {
  harnesses: readonly HarnessListing[];
}) {
  if (!harnesses.length) return null;
  const supported = harnesses.filter((h) => h.support.state === "supported");
  const later = harnesses.filter((h) => h.support.state !== "supported");
  return (
    <div className="form-field share-harnesses" data-field="harnesses">
      <span>Agents that can run in it</span>
      <p className="share-note">
        {supported.length
          ? `${supported.map((h) => harnessName(h.id)).join(", ")} can run now.`
          : "No agent can run yet."}
      </p>
      {later.length ? (
        <details className="share-protections" data-field="harnesses-later">
          <summary>Agents that can't run yet</summary>
          <ul>
            {later.map(({ id, support }) => (
              <li key={id} data-harness-support={support.state}>
                <b>{harnessName(id)}</b>: {SUPPORT_WORDS[support.state]}
                {support.reason ? `. ${support.reason}` : "."}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
