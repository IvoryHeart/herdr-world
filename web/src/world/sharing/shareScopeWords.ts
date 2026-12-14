import { SHARE_SCOPES, type ShareScope } from "../../../../shared/shareGrants";

/** What a permission is called, and in one plain sentence what it lets a person do. */
type ScopeWords = { label: string; sentence: string };

/**
 * The words for every permission. The type makes the list exhaustive: a new
 * scope in `SHARE_SCOPES` does not compile until it has its words here.
 */
const SCOPE_WORDS: Record<ShareScope, ScopeWords> = {
  join: {
    label: "Open the container",
    sentence:
      "Log in to it with full control of everything inside, and, as its network is open, probably reach services on your computer and network too.",
  },
  ask: {
    label: "Answer questions",
    sentence:
      "See the questions your agents ask there and answer them, without opening the container.",
  },
  "drive:prompt": {
    label: "Send prompts",
    sentence:
      'Take turns typing into its terminals and messaging an agent whose owner agrees, which is a courtesy between two Worlds and not a lock; needs "Open the container".',
  },
  "drive:approve": {
    label: "Approve actions",
    sentence:
      'Take turns answering the permission questions of an agent whose owner agrees, such as running a command, as a courtesy in the same way; needs "Open the container".',
  },
};

/** Ticked when a person invites someone: they answer questions, nothing more. */
export const DEFAULT_SCOPES: readonly ShareScope[] = ["ask"];

/** Every permission in its one order, with its words. */
export const scopeChoices = (): { scope: ShareScope; words: ScopeWords }[] =>
  SHARE_SCOPES.map((scope) => ({ scope, words: SCOPE_WORDS[scope] }));

/** A permission's short name. */
export const scopeLabel = (scope: ShareScope): string =>
  SCOPE_WORDS[scope].label;
