import { clock } from "./clock";
/** Request deduplication identity, including plain HTTP without randomUUID. */
export function createRequestId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `${clock.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  );
}
