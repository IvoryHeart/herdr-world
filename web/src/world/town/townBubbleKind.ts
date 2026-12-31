import type { TownCrowdMood } from "./townActors";
import { townHash } from "../spatial/look";
import { agentUrgency } from "../spatial/urgency";

/**
 * Blocked is urgent; a ledger question is quiet owner attention; a finish
 * follows both. An agent in the reception overflow crowd curses, then
 * snores, whatever it waits for: the crowd itself is the signal. An agent
 * whose state is unknown is confused, not asleep. An agent out of fuel
 * (stopped on its usage limit) shows an empty fuel can and a clock. A
 * working agent whose session has not moved (spatial/quietWork.ts) shows an
 * hourglass at its seat instead of typing; from the room level the seat's
 * step bubble (TownStepBubble) shows it instead, with how long it has gone
 * quiet beside it.
 */
export function townBubbleKind(
  status: string,
  asking: boolean,
  seen: boolean,
  level: string,
  mode: string,
  chatting: boolean,
  typingFrame: number,
  mood: TownCrowdMood | null = null,
  fuel = false,
  quiet = false,
) {
  if (mood === "grumble") return "curse";
  if (mood === "nap") return "sleep";
  // Out of fuel says so at every distance a waiting agent does. From the
  // room level the seat's DOM mark (TownFuelMark) shows it instead, above
  // the room's plate and the seat tags that cover the canvas.
  const urgent = agentUrgency({ status, asking, seen, fuel });
  if (urgent === "fuel")
    return level === "room" || level === "desk" ? null : "fuel";
  if (urgent) return urgent;
  if (quiet && status === "working" && mode === "seat")
    return level === "room" || level === "desk" ? null : "quiet";
  if ((level === "room" || level === "desk") && status === "unknown")
    return "confused";
  if (level === "desk" && status === "idle" && mode === "stand") return "idle";
  if (
    (level === "room" || level === "desk") &&
    status === "idle" &&
    mode === "seat"
  )
    return "sleep";
  return chatting
    ? (`typing${typingFrame % 3}` as "typing0" | "typing1" | "typing2")
    : null;
}

/** Working agents chat in short bursts: a typing bubble a third of the time. */
export function townAgentChatting(
  key: string,
  clock: number,
  level: string,
  status: string,
  mode: string,
  animate: boolean,
) {
  const phase = clock * 0.35 + (townHash(key) % 97) / 97;
  return (
    (level === "room" || level === "desk") &&
    animate &&
    status === "working" &&
    mode === "seat" &&
    phase - Math.floor(phase) < 0.33
  );
}
