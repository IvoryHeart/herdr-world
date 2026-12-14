import { createSharePending } from "./sharePending";

/** Share changes (invite, accept, permissions, revoke) sent and not yet published. */
const shares = createSharePending("shares");

/**
 * What is pending now, by key.
 * @internal Tests read it without rendering.
 */
export const readPendingShares = shares.read;

/** What is pending now, by key, in words such as "Revoking…". */
export const usePendingShares = shares.use;

/** Mark a share change pending; see `createSharePending`. */
export const holdSharePending = shares.hold;
