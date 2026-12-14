/**
 * How often and how many at once another computer may call (openspec
 * share-world, D14), counted per address before World asks who it is. The
 * table of addresses is bounded: addresses back at a full allowance are
 * forgotten first, and while none is, a new address is refused.
 */
import { PEER_LIMITS } from "./protocol";

type Bucket = { tokens: number; at: number; open: number };

export function createAdmissionLimits(now: () => number) {
  const buckets = new Map<string, Bucket>();
  let open = 0;

  const refill = (bucket: Bucket, at: number) => {
    const gained = Math.floor((at - bucket.at) / PEER_LIMITS.refillMs);
    if (gained <= 0) return;
    bucket.tokens = Math.min(PEER_LIMITS.burst, bucket.tokens + gained);
    bucket.at += gained * PEER_LIMITS.refillMs;
  };
  const forgetRested = (at: number) => {
    for (const [address, bucket] of buckets) {
      refill(bucket, at);
      if (bucket.open === 0 && bucket.tokens === PEER_LIMITS.burst)
        buckets.delete(address);
    }
  };

  return {
    /** Admits one call and returns its release, or null when it is too many. */
    enter(address: string): (() => void) | null {
      const at = now();
      let bucket = buckets.get(address);
      if (!bucket) {
        if (buckets.size >= PEER_LIMITS.addresses) forgetRested(at);
        if (buckets.size >= PEER_LIMITS.addresses) return null;
        bucket = { tokens: PEER_LIMITS.burst, at, open: 0 };
        buckets.set(address, bucket);
      }
      refill(bucket, at);
      if (bucket.tokens <= 0) return null;
      bucket.tokens -= 1;
      if (
        open >= PEER_LIMITS.inFlight ||
        bucket.open >= PEER_LIMITS.inFlightPerAddress
      )
        return null;
      const held = bucket;
      open += 1;
      held.open += 1;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        open -= 1;
        held.open -= 1;
      };
    },
  };
}
