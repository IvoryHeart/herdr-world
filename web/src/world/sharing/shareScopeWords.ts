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
  view: {
    label: "See the share",
    sentence:
      "Lists the share in their World, as every share is, and shows nothing inside the container.",
  },
  ask: {
    label: "Answer questions",
    sentence:
      "See the questions your agents ask there and answer them, without opening the container.",
  },
  "drive:prompt": {
    label: "Send prompts",
    sentence:
      'Type into its terminals, and message an agent whose owner agrees, one person at a time; needs "Open the container".',
  },
  "drive:approve": {
    label: "Approve actions",
    sentence:
      'Answer the permission questions of an agent whose owner agrees, such as running a command; needs "Open the container".',
  },
};

/** Ticked when a person invites someone: they see the share and answer, nothing more. */
export const DEFAULT_SCOPES: readonly ShareScope[] = ["view", "ask"];

/** Every permission in its one order, with its words. */
export const scopeChoices = (): { scope: ShareScope; words: ScopeWords }[] =>
  SHARE_SCOPES.map((scope) => ({ scope, words: SCOPE_WORDS[scope] }));

/** A permission's short name. */
export const scopeLabel = (scope: ShareScope): string =>
  SCOPE_WORDS[scope].label;
