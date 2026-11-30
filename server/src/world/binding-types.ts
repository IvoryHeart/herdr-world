/** Durable identity. Runtime/transport fences deliberately live outside this record. */
export type BindingKind =
  | "pane"
  | "tab"
  | "workspace"
  | "terminal"
  | "session"
  | "host";
export type BindingPolicy =
  | "board-string"
  | "appearance"
  | "tab-colour"
  | "desk-pin"
  | "interest"
  | "desk"
  | "watchlist"
  | "seat"
  | "place";
export type BindingIdentity = {
  adapter: string;
  instance: string;
  kind: BindingKind;
  native_id: string;
  evidence: { terminals: string[]; session?: string };
};
export type BindingInput = BindingIdentity & {
  record_id: string;
  slot: string;
  policy: BindingPolicy;
};
export type SourceBinding = BindingInput & {
  id: string;
  revision: number;
  state: "attached" | "unresolved" | "unconfirmed" | "ended";
  checked_at: number | null;
};
export type BindingFence = {
  adapter: string;
  instance: string;
  service_incarnation: string;
  generation: number;
};
export type BindingEntity = {
  native_id: string;
  terminals: readonly string[];
  session?: string;
};
export type BindingEvent =
  | { type: "offline" }
  | {
      type: "listing";
      fence: BindingFence;
      complete: boolean;
      entities: readonly BindingEntity[];
    }
  | {
      type: "world-move";
      fence: BindingFence;
      from: string;
      target: BindingEntity;
    }
  | {
      type: "absence";
      fence: BindingFence;
      native_id: string;
      via: "close" | "not-found";
    }
  | { type: "user-keep"; target: BindingIdentity }
  | { type: "user-detach" };
export type BindingResolution = {
  binding: SourceBinding;
  /** Ephemeral; callers still recheck their exact runtime lease before dispatch. */
  target: (BindingIdentity & { fence: BindingFence }) | null;
};
export const bindingPolicies = {
  desk: {
    listingMove: true,
    close: true,
    notFound: true,
    listingAbsence: true,
    lifetime: "clear",
    sessionEnd: true,
  },
  watchlist: {
    listingMove: true,
    close: true,
    notFound: true,
    listingAbsence: true,
    lifetime: "clear",
  },
  "board-string": {
    listingMove: false,
    close: true,
    notFound: true,
    listingAbsence: false,
    lifetime: "needs-home",
  },
  appearance: {
    listingMove: true,
    close: false,
    notFound: false,
    listingAbsence: true,
    lifetime: "clear",
  },
  "tab-colour": {
    listingMove: true,
    close: true,
    notFound: false,
    listingAbsence: true,
    lifetime: "clear",
  },
  /** A Town desk pin closes with its tab, as `tab-colour` does (task 7.1). */
  "desk-pin": {
    listingMove: true,
    close: true,
    notFound: false,
    listingAbsence: true,
    lifetime: "clear",
  },
  /**
   * An agent's seat (world-agent-identity design §2): the witnessed terminal
   * in a current, complete listing. It never moves by listing; it ends when
   * the terminal closes or no longer runs the agent's harness.
   */
  seat: {
    listingMove: false,
    close: true,
    notFound: false,
    listingAbsence: true,
    lifetime: "clear",
  },
  /**
   * A host, room or tab place (world-agent-identity task 7.2). A host's never
   * ends; a room or tab ends when its runtime closes it, never by a listing
   * gap alone. It holds no terminal when its place has none (a host).
   */
  place: {
    listingMove: false,
    close: true,
    notFound: false,
    listingAbsence: false,
    lifetime: "clear",
  },
  interest: {
    listingMove: true,
    close: false,
    notFound: false,
    listingAbsence: true,
    lifetime: "clear",
  },
} as const;
