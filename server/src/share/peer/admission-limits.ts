/**
 * How often and how many at once another computer may call (openspec
 * share-world, D14), counted per address before World asks who it is. Calls
 * still being identified have places of their own, so callers nobody has
 * identified can't use up those of a person whose grant was verified. The
 * table of addresses is bounded: addresses back at a full allowance are
 * forgotten first, and while none is, a new address is refused.
 */
import { PEER_LIMITS } from "./protocol";

type Bucket = { tokens: number; at: number; open: number };

/** One call's place: first among those being identified, then, once its grant is verified, among the admitted. */
type Place = {
  /** Moves it on; false when as many as may be are admitted already. */
  admit(): boolean;
  /** Gives it back; more than once does nothing. */
  leave(): void;
};

export function createAdmissionLimits(now: () => number) {
  const buckets = new Map<string, Bucket>();
  let identifying = 0;
  let admitted = 0;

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
    /** Takes a place for one call to be identified in, or null when it is too many. */
    enter(address: string): Place | null {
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
        identifying >= PEER_LIMITS.identifying ||
        bucket.open >= PEER_LIMITS.inFlightPerAddress
      )
        return null;
      const held = bucket;
      identifying += 1;
      held.open += 1;
      let stage: "identifying" | "admitted" | "left" = "identifying";
      return {
        admit() {
          if (stage !== "identifying" || admitted >= PEER_LIMITS.inFlight)
            return false;
          stage = "admitted";
          identifying -= 1;
          admitted += 1;
          return true;
        },
        leave() {
          if (stage === "left") return;
          if (stage === "admitted") admitted -= 1;
          else identifying -= 1;
          stage = "left";
          held.open -= 1;
        },
      };
    },
  };
}
