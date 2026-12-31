/**
 * What can be done with a selection, in every spatial view (Town, the World
 * view): the card's nine places, each with its key and, when it can't run,
 * why. The card, the phone's sheet, the keys and Cmd+K all read this one
 * table; a view only gives the handlers. A place never moves: an action that
 * doesn't apply stays where it is, dimmed.
 */

import type { ShortcutId } from "../../../shortcutBindings";

export type PlayActionId =
  | "answer"
  | "chat"
  | "terminal"
  | "move"
  | "newAgent"
  | "details"
  | "done"
  | "team"
  | "bin";

export type PlayAction = {
  id: PlayActionId;
  label: string;
  shortcut: ShortcutId;
  /** Why it can't run now; null when it can. */
  why: string | null;
};

/** What the table reads of the selected thing: World's published facts. */
export type PlaySubject =
  | {
      kind: "agent";
      /** Its host is offline: only its last known state is drawn. */
      stale: boolean;
      /** World only watches it, and why. */
      viewOnly: { reason: string; watch: boolean } | null;
      /** It asked a question, or is blocked on one. */
      asking: boolean;
      /** It finished, and nobody has reviewed that yet. */
      finished: boolean;
      canChat: boolean;
      /** It has files, changes or a history to show. */
      hasDetails: boolean;
      /** It sits at a desk, which is what moves. */
      hasDesk: boolean;
      /** Why no agent can start beside it; null when one can. */
      newAgent: string | null;
      binnable: boolean;
    }
  | {
      kind: "room";
      stale: boolean;
      /** Why no agent can start in it; null when one can. */
      newAgent: string | null;
      /** Why it has no shell to open; null when it has. */
      shell: string | null;
    }
  | { kind: "place"; name: string }
  | {
      /** A program, never an agent: a pull request's checks, or a tick. */
      kind: "robot";
      terminal: boolean;
      lastRun: boolean;
      handler: boolean;
    };

const SHORTCUTS: Record<PlayActionId, ShortcutId> = {
  answer: "play.answer",
  chat: "play.chat",
  terminal: "play.terminal",
  move: "play.move",
  newAgent: "play.newAgent",
  details: "play.details",
  done: "play.done",
  team: "play.team",
  bin: "play.bin",
};

/** The card's places, left to right and down. @internal */
export const PLAY_ACTION_IDS = Object.keys(SHORTCUTS) as PlayActionId[];

const LABELS: Record<PlayActionId, string> = {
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

type Entry = { label?: string; why: string | null };

const OFFLINE = "Its host is offline";

function agentEntries(
  subject: Extract<PlaySubject, { kind: "agent" }>,
): Record<PlayActionId, Entry> {
  const { viewOnly } = subject;
  // What acts on the agent itself needs its live runtime.
  const live = (why: string | null) =>
    subject.stale ? OFFLINE : (viewOnly?.reason ?? why);
  const need = (has: boolean, why: string) => (has ? null : why);
  return {
    answer: { why: live(need(subject.asking, "It isn't asking anything")) },
    chat: {
      why: subject.stale
        ? OFFLINE
        : subject.canChat
          ? null
          : (viewOnly?.reason ?? "It has no chat"),
    },
    // An agent World only watches still shows its terminal.
    terminal: {
      why: subject.stale
        ? OFFLINE
        : viewOnly && !viewOnly.watch
          ? viewOnly.reason
          : null,
    },
    move: {
      why: subject.stale
        ? OFFLINE
        : need(subject.hasDesk, "It has no desk to move"),
    },
    newAgent: { why: subject.newAgent },
    details: { why: need(subject.hasDetails, "It has no files or history") },
    done: { why: live(need(subject.finished, "Nothing to review yet")) },
    team: {
      why: subject.stale ? OFFLINE : need(subject.hasDesk, "It has no desk"),
    },
    bin: {
      why: subject.stale
        ? OFFLINE
        : need(subject.binnable, "World can't put it in the bin"),
    },
  };
}

function entries(subject: PlaySubject): Record<PlayActionId, Entry> {
  if (subject.kind === "agent") return agentEntries(subject);
  const only = (why: string, own: Partial<Record<PlayActionId, Entry>>) =>
    Object.fromEntries(
      PLAY_ACTION_IDS.map((id) => [id, own[id] ?? { why }]),
    ) as Record<PlayActionId, Entry>;
  if (subject.kind === "room")
    return only("For an agent, not a room", {
      chat: { label: "Open", why: null },
      terminal: {
        label: "New shell",
        why: subject.stale ? OFFLINE : subject.shell,
      },
      newAgent: { why: subject.newAgent },
    });
  if (subject.kind === "place")
    return only("For an agent, not a building", {
      chat: { label: "Open", why: null },
    });
  return only("For an agent, not a robot", {
    chat: {
      label: "Handler",
      why: subject.handler ? null : "Nobody is named to handle it",
    },
    terminal: { why: subject.terminal ? null : "It has no terminal here" },
    details: {
      label: "Last run",
      why: subject.lastRun ? null : "No run is known yet",
    },
    bin: { label: "Stop", why: "World can't stop it" },
  });
}

/** The nine actions of `subject`, always all of them, in the card's order. */
export function playActions(subject: PlaySubject): PlayAction[] {
  const own = entries(subject);
  return PLAY_ACTION_IDS.map((id) => ({
    id,
    label: own[id].label ?? LABELS[id],
    shortcut: SHORTCUTS[id],
    why: own[id].why,
  }));
}
