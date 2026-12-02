let pending = false;

/** Testing-only preview failure; consumed before routing and used once. */
export function consumeInspectorFocusTrial(url: URL) {
  pending = url.searchParams.has("inspectorFocusFailure");
  if (!pending) return;
  url.searchParams.delete("inspectorFocusFailure");
  history.replaceState(history.state, "", url);
}

export function takeInspectorFocusFailure() {
  const fail = pending;
  pending = false;
  return fail;
}
