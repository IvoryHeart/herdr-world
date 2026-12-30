/**
 * Who answers the plain keys typed with nothing focused. A chat's question
 * takes them while it waits, so a view's own keys on the page stay out of
 * its way, whichever listener runs first.
 */
let holders = 0;

/** Holds the page's plain keys until the returned function is called. */
export function holdPageKeys() {
  holders++;
  let held = true;
  return () => {
    if (held) holders--;
    held = false;
  };
}

/** Whether `event` is a plain key on the page that a question answers. */
export function pageKeyHeld(event: KeyboardEvent) {
  return (
    holders > 0 &&
    event.target === document.body &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey
  );
}
