import { Users } from "lucide-react";
import { otherWorldName } from "../../../../shared/shareGrants";
import type { ShareRow } from "./sharesModel";

/**
 * One share: who shares what with whom, where it stands, what the other
 * person may do and what is pending on it. Only the callbacks send.
 */
export function ShareItem({
  row,
  pending,
  onInvitation,
  onAllow,
  onDeny,
  onScopes,
  onNetwork,
  onRevoke,
  onLoginKey,
  onLeave,
}: {
  row: ShareRow;
  /** Words for a change in flight on this share, or undefined. */
  pending: string | undefined;
  onInvitation: () => void;
  onAllow: () => void;
  onDeny: () => void;
  onScopes: () => void;
  onNetwork: () => void;
  onRevoke: () => void;
  onLoginKey: () => void;
  onLeave: () => void;
}) {
  const busy = pending !== undefined;
  const { share } = row;
  return (
    <li
      className="integration-row share-item"
      data-share-uid={share.uid}
      data-share-state={share.state}
    >
      <span className="integration-icon" aria-hidden="true">
        <Users size={15} />
      </span>
      <div className="integration-row-copy">
        <span className="integration-row-title">
          <strong>{row.headline}</strong>
        </span>
        <p className="integration-row-detail">
          {row.status} · {row.permissions} ·{" "}
          <span data-field="network">{row.network}</span>
          {pending ? ` · ${pending}` : ""}
        </p>
        {share.role === "recipient" && share.state === "active" ? (
          <p className="integration-row-detail">
            Only {otherWorldName(share)} can change this share.
          </p>
        ) : null}
        {row.mayAnswerJoin && share.pending?.login_key ? (
          <p className="integration-row-detail share-key">
            Their login key {share.pending.login_key}
          </p>
        ) : null}
        {share.login_key ? (
          <p className="integration-row-detail share-key">
            Login key {share.login_key}
          </p>
        ) : null}
        {share.host_key ? (
          <p className="integration-row-detail share-key">
            Container fingerprint {share.host_key}
          </p>
        ) : null}
        {share.problem ? (
          <p className="integration-row-detail share-problem" role="status">
            {share.problem}
          </p>
        ) : null}
      </div>
      {row.mayChange ? (
        <span className="integration-row-actions">
          {row.mayAnswerJoin ? (
            <>
              <button type="button" disabled={busy} onClick={onAllow}>
                Allow
              </button>
              <button
                type="button"
                className="ghost"
                disabled={busy}
                onClick={onDeny}
              >
                Deny
              </button>
            </>
          ) : null}
          {row.mayInviteAgain ? (
            <button
              type="button"
              className="ghost"
              disabled={busy}
              onClick={onInvitation}
            >
              Invite again…
            </button>
          ) : null}
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={onScopes}
          >
            Permissions…
          </button>
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={onNetwork}
          >
            Network…
          </button>
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={onRevoke}
          >
            Revoke…
          </button>
        </span>
      ) : null}
      {row.mayAnswer ? (
        <span className="integration-row-actions">
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={onLoginKey}
          >
            {share.login_key ? "Change key…" : "Add login key…"}
          </button>
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={onLeave}
          >
            Leave…
          </button>
        </span>
      ) : null}
      {row.mayWithdraw ? (
        <span className="integration-row-actions">
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={onLeave}
          >
            Stop waiting…
          </button>
        </span>
      ) : null}
      {row.mayRemove ? (
        <span className="integration-row-actions">
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={onLeave}
          >
            Remove…
          </button>
        </span>
      ) : null}
    </li>
  );
}
