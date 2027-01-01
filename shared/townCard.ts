/**
 * The action card's table: the selected thing's nine actions, always in the
 * same places, each with its label, its key (`TOWN_PLAY_KEYS` in
 * shared/townKeys.ts) and, when it can't run, why. An action that doesn't
 * apply stays where it is, dimmed. The Herdr app's Town draws its card from
 * it; a view adds only what it can't do itself.
 *
 * No imports: `bun run herdr-app:build` writes it into the app's mod as JS.
 */

export type TownActionId =
  | "answer"
  | "chat"
  | "terminal"
  | "move"
  | "newAgent"
  | "details"
  | "done"
  | "team"
  | "bin";

export type TownAction = {
  id: TownActionId;
  label: string;
  /** Its key's name in TOWN_PLAY_KEYS, or null when it has none. */
  key: string | null;
  /** Why it can't run now; null when it can. */
  why: string | null;
};

/** What the table reads of the selected thing: World's published facts. */
export type TownSubject =
  | {
      kind: "agent";
      /** Its host is offline: only its last known state is drawn. */
      stale: boolean;
      /** It asked a question, or is blocked on one. */
      asking: boolean;
      /** It finished, and nobody has reviewed that yet. */
      finished: boolean;
      /** It sits at a desk, which is what moves. */
      hasDesk: boolean;
    }
  | { kind: "room"; stale: boolean }
  | { kind: "place" };

/** The card's places, left to right. */
const LABELS: Record<TownActionId, string> = {
  answer: "Answer",
  chat: "Chat",
  terminal: "Terminal",
  move: "Move to…",
  newAgent: "New agent",
  details: "Details",
  done: "Mark done",
  team: "Team up…",
  bin: "Bin…",
};
const IDS = Object.keys(LABELS) as TownActionId[];

const KEYS: Partial<Record<TownActionId, string>> = {
  terminal: "play.terminal",
  move: "play.move",
};

type Entry = { label?: string; key?: string; why: string | null };

const OFFLINE = "Its host is offline";

function entries(subject: TownSubject): Partial<Record<TownActionId, Entry>> {
  if (subject.kind === "agent") {
    const live = (why: string | null) => (subject.stale ? OFFLINE : why);
    const need = (has: boolean, why: string) => live(has ? null : why);
    return {
      answer: { why: need(subject.asking, "It isn't asking anything") },
      chat: { why: live(null) },
      terminal: { why: live(null) },
      move: { why: need(subject.hasDesk, "It has no desk to move") },
      newAgent: { why: null },
      details: { why: null },
      done: { why: need(subject.finished, "Nothing to review yet") },
      team: { why: need(subject.hasDesk, "It has no desk") },
      bin: { why: need(subject.finished, "It is still at work") },
    };
  }
  const open = { label: "Open", key: "play.open", why: null };
  if (subject.kind === "room")
    return {
      chat: open,
      terminal: {
        label: "New shell",
        why: subject.stale ? OFFLINE : null,
      },
      newAgent: { why: subject.stale ? OFFLINE : null },
    };
  return { chat: open };
}

/** The nine actions of `subject`, always all of them, in the card's order. */
export function townActions(subject: TownSubject): TownAction[] {
  const own = entries(subject);
  const other =
    subject.kind === "room"
      ? "For an agent, not a room"
      : "For an agent, not a building";
  return IDS.map((id) => {
    const entry = own[id] ?? { why: other };
    return {
      id,
      label: entry.label ?? LABELS[id],
      key: entry.key ?? KEYS[id] ?? null,
      why: entry.why,
    };
  });
}
