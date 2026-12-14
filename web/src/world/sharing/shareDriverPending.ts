import { createSharePending } from "./sharePending";

/** Driver changes this browser has sent and World has not yet published. */
const drivers = createSharePending("shareDrivers");

/** What is pending now, by terminal (`driveKey`), such as "Taking…". */
export const usePendingShareDrivers = drivers.use;

/** Mark a driver change pending; see `createSharePending`. */
export const holdShareDriverPending = drivers.hold;

/**
 * What is pending now, by terminal.
 * @internal Tests read it without rendering.
 */
export const readPendingShareDrivers = drivers.read;
