// Written by `bun run herdr-app:build` from shared/townCard.ts. Do not edit.
const LABELS = {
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
const IDS = Object.keys(LABELS);
const KEYS = {
  terminal: "play.terminal",
  move: "play.move",
};
const OFFLINE = "Its host is offline";
function entries(subject) {
  if (subject.kind === "agent") {
    const live = (why) => (subject.stale ? OFFLINE : why);
    const need = (has, why) => live(has ? null : why);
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
export function townActions(subject) {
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
