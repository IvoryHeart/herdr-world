import { useState } from "react";
import type { ShareDriveCommands } from "./shareDriveCommands";
import { driveKey, shareDriveCommands } from "./shareDriveCommands";
import type { ShareDrive } from "./shareDriveModel";
import { usePendingShareDrivers } from "./shareDriverPending";
import { ShareDriveAgree } from "./ShareDriveAgree";
import "./ShareDrive.css";

/**
 * Who drives a shared container's terminal, with the changes this World's
 * person may make: Drive, Release and, for an agent's owner, Agree to a named
 * person and Withdraw. A view that cannot type says why in words and shows
 * this in place of its input. Every change goes to World as a command naming
 * the revision shown; the bar changes only when World publishes the result.
 */
export function ShareDriveBar({ drive }: { drive: ShareDrive }) {
  return (
    <ShareDriveBarView
      drive={drive}
      commands={shareDriveCommands}
      pending={usePendingShareDrivers()}
    />
  );
}

/**
 * The bar for what World published; the commands and pending words are given.
 * @internal Tests render it with their own commands.
 */
export function ShareDriveBarView({
  drive,
  commands,
  pending,
}: {
  drive: ShareDrive;
  commands: ShareDriveCommands;
  pending: ReadonlyMap<string, string>;
}) {
  const [failure, setFailure] = useState<string | null>(null);
  const words = pending.get(driveKey(drive));
  const busy = words !== undefined;
  const run = async (change: Promise<string | null>) => {
    setFailure(null);
    setFailure(await change);
  };
  const offered = (kind: string) =>
    drive.offers.find((offer) => offer.kind === kind);
  const take = offered("take");
  return (
    <section
      className="world-share-drive"
      aria-label="Driving this terminal"
      data-share-drive={drive.typing ? "you" : "not-you"}
    >
      <span className="world-share-drive-status">
        {drive.status.length ? drive.status.join(" · ") : "Nobody is driving."}
      </span>
      {drive.typing ? null : (
        <span className="muted" role="status">
          {drive.reason}
        </span>
      )}
      {words ? (
        <small className="muted" role="status">
          {words}
        </small>
      ) : null}
      <span className="world-share-actions">
        {take?.kind === "take" ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(commands.take(drive, take.scopes))}
          >
            Drive
          </button>
        ) : null}
        {offered("release") ? (
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={() => void run(commands.release(drive))}
          >
            Release
          </button>
        ) : null}
        {offered("agree") ? (
          <ShareDriveAgree
            people={drive.people}
            disabled={busy}
            onAgree={(to, scopes) =>
              void run(commands.agree(drive, to, scopes))
            }
          />
        ) : null}
        {offered("withdraw") ? (
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={() => void run(commands.withdraw(drive))}
          >
            Withdraw agreement
          </button>
        ) : null}
      </span>
      {failure ? (
        <p className="modal-error" role="alert">
          {failure}
        </p>
      ) : null}
    </section>
  );
}
