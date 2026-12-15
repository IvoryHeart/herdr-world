/**
 * The direct route between two people's Worlds (openspec share-world, D14):
 * a small port over iroh, so the rest of sharing never sees the library.
 * An endpoint is bound with this World's own secret key; every connection,
 * whichever side dialled, names the other side's endpoint id as the QUIC
 * handshake verified it, and carries bidirectional streams of bytes.
 *
 * `testing/fake-net.ts` is the in-memory version for unit tests; `iroh.ts`
 * builds the real one from the bindings `library.ts` loads.
 */

/** The one protocol two Worlds speak over a connection. */
export const SHARE_ALPN = "herdr-world/share/1";

/** One bidirectional stream. */
export type DirectStream = {
  /** Up to `limit` bytes as they come; null once the other side finished. */
  read(limit: number): Promise<Uint8Array | null>;
  /** Resolves once the bytes are on their way; flow control may hold it. */
  write(bytes: Uint8Array): Promise<void>;
  /** Nothing more is sent from this side. */
  finish(): Promise<void>;
  /** Ends both directions at once; more than once is fine. */
  abort(): void;
};

/** One connection, either side. */
export type DirectConnection = {
  /** The other side's endpoint id, as the handshake verified it. */
  readonly remote: string;
  open(): Promise<DirectStream>;
  /** The next stream the other side opened; null once the connection ended. */
  accept(): Promise<DirectStream | null>;
  close(): void;
};

/** This World's endpoint, bound with its own secret key. */
export type DirectEndpoint = {
  /** Its endpoint id: the public half of the key. */
  readonly id: string;
  /** The next verified incoming connection; null once the endpoint closed. */
  incoming(): Promise<DirectConnection | null>;
  /** Connects to another endpoint by its id alone. */
  dial(endpoint: string): Promise<DirectConnection>;
  /** Whether other endpoints may connect at all (the protocol is offered). */
  listen(on: boolean): void;
  close(): Promise<void>;
};

export type DirectNet = {
  /** Binds this World's endpoint; `listening` offers the protocol from the start. */
  bind(secretKey: Uint8Array, listening: boolean): Promise<DirectEndpoint>;
};

/** A fresh secret key: an ed25519 seed is any 32 random bytes. */
export const newSecretKey = (): Uint8Array =>
  crypto.getRandomValues(new Uint8Array(32));
