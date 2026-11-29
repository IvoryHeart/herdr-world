## Decisions

Use the existing shared card placement measurement to detect actual overflow,
including when shell chrome is revealed or the viewport changes. Only overflowing
overview summaries accept pointer input; fitting summaries retain canvas input.
Keep a scrolling summary visible through its own hover after canvas hover clears.
Expose its native scrollbar and contain scrolling inside the card.

## Verification

Exercise synthetic Town overview cards in the existing desktop and phone-width
browser fixtures. Reveal chrome to constrain the visible area, move the native
mouse onto the summary, clear canvas hover, and wheel to its last rows without
changing Town zoom. Leave the card to verify dismissal. Use browser layout and
input event waits; no fixed sleeps or live runtimes.
