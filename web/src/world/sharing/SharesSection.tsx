import { useState, useSyncExternalStore } from "react";
import {
  olderRevokedLine,
  type PublishedShare,
  type PublishedShareInvite,
} from "../../../../shared/shareGrants";
import { copyTextWithFeedback } from "../../copyText";
import { worldRuntimeStore } from "../runtimeStore";
import { AcceptDialog } from "./AcceptDialog";
import { InvitationDialog } from "./InvitationDialog";
import { InviteDialog } from "./InviteDialog";
import { takeJoinLink } from "./joinLink";
import { LeaveDialog } from "./LeaveDialog";
import { LoginKeyDialog } from "./LoginKeyDialog";
import { NetworkDialog } from "./NetworkDialog";
import { RevokeDialog } from "./RevokeDialog";
import { ScopesDialog } from "./ScopesDialog";
import { ShareItem } from "./ShareItem";
import {
  type ShareGrantCommands,
  shareGrantCommands,
  shareKey,
} from "./shareGrantCommands";
import { usePendingShares } from "./shareGrantPending";
import { shareRows } from "./sharesModel";
import "./SharePeople.css";

const publishedShares = () => worldRuntimeStore.get().shares;
const publishedOlder = () => worldRuntimeStore.get().sharesOlderRevoked ?? 0;
const publishedInvite = () => worldRuntimeStore.get().shareInvite;

/**
 * Integrations → Containers, below the containers: the shares with other
 * people. Reads what World published and sends changes as commands; the
 * list changes only when World publishes the result.
 */
export function SharesSection() {
  const shares = useSyncExternalStore(
    worldRuntimeStore.subscribe,
    publishedShares,
    publishedShares,
  );
  const older = useSyncExternalStore(
    worldRuntimeStore.subscribe,
    publishedOlder,
    publishedOlder,
  );
  const invite = useSyncExternalStore(
    worldRuntimeStore.subscribe,
    publishedInvite,
    publishedInvite,
  );
  // The invitation link that opened World, once.
  const [joining] = useState(takeJoinLink);
  return (
    <SharesSectionView
      {...(joining ? { joining } : {})}
      invite={invite}
      shares={shares}
      older={older}
      commands={shareGrantCommands}
      pending={usePendingShares()}
      onCopy={(text) => void copyTextWithFeedback(text)}
    />
  );
}

type Open =
  | { dialog: "invite" }
  | { dialog: "accept"; link?: string }
  | {
      dialog: "invitation" | "scopes" | "network" | "revoke" | "key" | "leave";
      share: PublishedShare;
    }
  | null;

/**
 * The section for what World published; the commands, pending words and
 * clipboard are given.
 * @internal Tests render it with their own commands.
 */
export function SharesSectionView({
  invite,
  shares,
  older = 0,
  commands,
  pending,
  joining,
  onCopy,
}: {
  /** Where an invitation can go now, as World's service published it. */
  invite: PublishedShareInvite | undefined;
  shares: readonly PublishedShare[] | undefined;
  /** Older revoked shares World keeps but doesn't publish (R2-B8). */
  older?: number;
  commands: ShareGrantCommands;
  pending: ReadonlyMap<string, string>;
  /** An invitation link that opened World: Join opens with it. */
  joining?: string;
  onCopy: (text: string) => void;
}) {
  const [open, setOpen] = useState<Open>(
    joining ? { dialog: "accept", link: joining } : null,
  );
  const [failure, setFailure] = useState<string | null>(null);
  /** Allow or Deny, at the revision shown; a refusal is said here. */
  const answer = async (share: PublishedShare, allow: boolean) => {
    setFailure(null);
    const sent = await commands.answer(share, allow);
    if ("why" in sent) setFailure(sent.why);
  };
  const close = () => setOpen(null);
  const rows = shareRows(shares);
  const targets = invite?.targets ?? [];
  const why =
    invite?.why ?? "World has not said where an invitation can go yet.";
  const newPending = pending.get(shareKey(null));
  return (
    <section className="shares" aria-label="Shares with people">
      <div className="shared-containers-head">
        <h3>Shares with people</h3>
        <span className="integration-row-actions">
          <button
            type="button"
            className="ghost"
            disabled={!targets.length}
            onClick={() => setOpen({ dialog: "invite" })}
          >
            Invite a person…
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => setOpen({ dialog: "accept" })}
          >
            Join with a link…
          </button>
        </span>
      </div>
      {!targets.length ? <p className="integrations-help">{why}</p> : null}
      {failure ? (
        <p className="modal-error" role="alert">
          {failure}
        </p>
      ) : null}
      {newPending ? (
        <p className="integrations-help" role="status">
          {newPending}
        </p>
      ) : null}
      {rows.length ? (
        <ul className="integrations-list" aria-label="Shares">
          {rows.map((row) => (
            <ShareItem
              key={row.share.uid}
              row={row}
              pending={pending.get(shareKey(row.share.uid))}
              onInvitation={() =>
                setOpen({ dialog: "invitation", share: row.share })
              }
              onAllow={() => void answer(row.share, true)}
              onDeny={() => void answer(row.share, false)}
              onScopes={() => setOpen({ dialog: "scopes", share: row.share })}
              onNetwork={() => setOpen({ dialog: "network", share: row.share })}
              onRevoke={() => setOpen({ dialog: "revoke", share: row.share })}
              onLoginKey={() => setOpen({ dialog: "key", share: row.share })}
              onLeave={() => setOpen({ dialog: "leave", share: row.share })}
            />
          ))}
        </ul>
      ) : (
        <p className="integrations-empty">
          No one has this World's containers yet, and no one has shared theirs
          with you.
        </p>
      )}
      {older ? (
        <p className="integrations-help">{olderRevokedLine(older)}</p>
      ) : null}
      {open?.dialog === "invite" ? (
        <InviteDialog
          targets={targets}
          commands={commands}
          onCopy={onCopy}
          onClose={close}
        />
      ) : null}
      {open?.dialog === "accept" ? (
        <AcceptDialog
          commands={commands}
          {...(open.link ? { initial: open.link } : {})}
          onClose={close}
        />
      ) : null}
      {open?.dialog === "invitation" ? (
        <InvitationDialog
          share={open.share}
          commands={commands}
          onCopy={onCopy}
          onClose={close}
        />
      ) : null}
      {open?.dialog === "scopes" ? (
        <ScopesDialog share={open.share} commands={commands} onClose={close} />
      ) : null}
      {open?.dialog === "network" ? (
        <NetworkDialog share={open.share} commands={commands} onClose={close} />
      ) : null}
      {open?.dialog === "revoke" ? (
        <RevokeDialog share={open.share} commands={commands} onClose={close} />
      ) : null}
      {open?.dialog === "key" ? (
        <LoginKeyDialog
          share={open.share}
          commands={commands}
          onClose={close}
        />
      ) : null}
      {open?.dialog === "leave" ? (
        <LeaveDialog share={open.share} commands={commands} onClose={close} />
      ) : null}
    </section>
  );
}
