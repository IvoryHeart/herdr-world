/**
 * Who answers the plain keys typed with nothing focused. A chat's question
 * takes them while it waits on screen, so a view's own keys on the page stay
 * out of its way, whichever listener runs first.
 */
const holders = new Set<() => boolean>();

/**
 * Holds the page's plain keys until the returned function is called, but only
 * while `shown` says the holder is on screen. It is asked at each key: a
 * terminal is parked out of sight without its chat being drawn again.
 */
export function holdPageKeys(shown: () => boolean) {
  const holder = () => shown();
  holders.add(holder);
  return () => void holders.delete(holder);
}

/** Whether `event` is a plain key on the page that a question answers. */
export function pageKeyHeld(event: KeyboardEvent) {
  return (
    event.target === document.body &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    [...holders].some((shown) => shown())
  );
}
