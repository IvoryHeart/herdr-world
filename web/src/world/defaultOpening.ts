/**
 * The view the page opened at the root or an unknown path, until the shell
 * switches views (worldViewRouting.ts records it, WorldFoundationApp.tsx
 * ends it). A view that cannot draw there hands the page to Town instead of
 * showing an error nobody asked for (the World view's gate, world-view D13).
 * It imports nothing, so a view's lazy chunk can ask without the shell.
 */
let opened: string | null = null;

export function openDefaultView(view: string) {
  opened = view;
}

/** Whether the page is still in `view`, opened by default, never switched. */
export function inDefaultOpening(view: string) {
  return opened === view;
}

/** The shell switched views: the default opening is over. */
export function leaveDefaultOpening() {
  opened = null;
}
