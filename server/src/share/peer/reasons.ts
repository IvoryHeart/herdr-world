/**
 * Why a sharer's World refuses the person it already verified (openspec
 * share-world, D14). Only a code from this fixed list crosses, and only to
 * the invited person on their own computer; everyone else gets one answer
 * without a code. The person's World says it in the words here, which are its
 * own: nothing the other World writes is ever shown.
 */
const REASONS = {
  no_person: "Their World couldn't read who you are; update both Worlds.",
  same_world:
    "Both Worlds go by one identity, as when the settings of one were copied to the other.",
  other_world:
    "Another World already accepted this share; ask for a new invitation.",
  bad_key: "Their World couldn't read your login key.",
  network_changed:
    "The container's network changed since your invitation; ask for a new invitation.",
  question_closed: "This question is already closed or not shared with you.",
  terms_changed:
    "What they share with you changed since this question was shown; look at it again.",
  not_plain_text: "Their World takes an answer in plain text only.",
  too_many_logins:
    "Too many logins to this container are open; close one first.",
  no_login_key: "Their World has no login key of yours for this container.",
  not_running: "The shared container isn't running; ask them to start it.",
  key_changed: "Your login key changed meanwhile; try again.",
  not_allowed: "What they share with you doesn't allow that.",
  failed: "Their World couldn't do that just now; try again.",
} as const;

export type PeerReason = keyof typeof REASONS;

/** The header a refused login carries its code in; it has no body to read. */
export const REASON_HEADER = "x-share-reason";

const isReason = (value: unknown): value is PeerReason =>
  typeof value === "string" && Object.hasOwn(REASONS, value);

/** This World's sentence for a code the other sent, or null for anything else. */
export const reasonWords = (code: unknown): string | null =>
  isReason(code) ? REASONS[code] : null;
