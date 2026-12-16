/**
 * One open question as another World may read it: a sibling on this computer
 * (world/ask-peers.ts) or the other person in a share (share/peer/questions.ts).
 */
import type { PeerAsk } from "./ask-peers";
import type { LedgerAsk } from "./world-ledger";

/** The most questions one answer lists. */
export const SHARED_ASKS = 60;

/** What a home shares of one open ask: its words and who asked, no places. */
export function sharedAsk(ask: LedgerAsk) {
  return {
    id: ask.id,
    at: ask.at,
    actor: {
      label: ask.actor.label,
      verified: ask.actor.verified,
      ...(ask.actor.name ? { name: ask.actor.name } : {}),
      ...(ask.actor.agent ? { agent: ask.actor.agent } : {}),
    },
    question: ask.question,
    options: ask.options,
    owner_only: ask.owner_only,
  };
}

/**
 * Questions held in other people's Worlds (share/grants/letters.ts), listed
 * beside this World's own. Closing one closes it there, or says why not.
 */
export type OutsideAsks = {
  owns(id: string): boolean;
  list(): PeerAsk[];
  answer(id: string, answer: string): Promise<void>;
  dismiss(id: string): Promise<void>;
};
