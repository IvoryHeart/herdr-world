## Why

An agent's card in Town and the World view (#1847) gave seven buttons the same
weight in its head (Follow up, Open terminal, Shell, Move to…, Put in bin,
colour, close), with Mark reviewed and Next as two more full-width rows at
the bottom. Nothing said which to press. Open terminal appeared twice ("At
this desk" had its own), the usage line said "This run: usage unknown" on
every card, the context-fill bar and the room truncated each other ("16% in
Tow…"), and the card jumped once when the reply arrived.

## What Changes

- Top row: portrait (context fill under it), name, state and room, then
  **Next ›** and **×**. Next is never hidden.
- The reply keeps a four-line box, reserved before it arrives, so the card
  does not move; a longer reply offers **Read all in Chat ›**.
- Bottom row, in thumb reach: the state's action filled (Follow up when
  finished, Answer when waiting without offered answers, Open chat
  otherwise; beside offered answers Chat is outlined), **Mark reviewed** for
  finished work, then **⋯**.
- **⋯** holds Open terminal, Shell, Files, Move to…, Put in bin, desk colour,
  pin and usage, inside the card; an amber dot shows on ⋯ while the run has a
  usage warning.
- "At this desk" becomes one **Also here: name (state) ›** line per pane,
  which opens its terminal as before.
- Phone: the bottom sheet stands 16 px from both sides; controls are 40 px.

Where it went: Open terminal, Shell, Files, Move to…, Put in bin, colour, pin
and usage → ⋯ (one tap). At this desk → Also here. Next → top row.

## Impact

- Code: `web/src/world/spatial/peek/TownPeek.tsx`, `townPeek.css`,
  `peekActions.ts` (state's action, usage warning).
- Views: Town's hover card and the World view's card share the component;
  callers are unchanged.
- No World state, storage or protocol changes.
