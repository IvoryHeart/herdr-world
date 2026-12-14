/**
 * Who another World belongs to (openspec share-world, D14): the one question
 * the peer route asks about a caller, behind an interface so a network other
 * than Tailscale can answer it later. An answer is a verified fact or a
 * refusal with one plain reason; there is no "probably".
 */

/** A person's computer, as the network itself vouches for it. */
export type PeerIdentity = {
  /** The person's login, lower case. */
  login: string;
  /** The computer's stable id on that network; never an address or name. */
  node: string;
};

/** This computer on that network. */
export type SelfIdentity = { node: string; addresses: readonly string[] };

export type Verified<T> = { ok: true; value: T } | { ok: false; why: string };

/** For the integrations list: whether the network can vouch for anyone now. */
export type IdentityStatus = {
  state: "missing" | "stopped" | "signed_out" | "ready" | "failed";
  detail: string;
  version: string | null;
};

export type IdentityAdapter = {
  /** This computer's own node and addresses. */
  self(): Promise<Verified<SelfIdentity>>;
  /**
   * Who owns an address now; asked again for every call, never remembered.
   * `withinMs` ends the asking sooner than the network's own limit.
   */
  whois(address: string, withinMs?: number): Promise<Verified<PeerIdentity>>;
  /** Where a known computer is now, with the identity verified there. */
  locate(node: string): Promise<Verified<PeerIdentity & { address: string }>>;
  status(): Promise<IdentityStatus>;
};
