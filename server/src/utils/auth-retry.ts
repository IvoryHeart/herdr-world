/** Equal jitter avoids synchronized credential prompts; attempts never expire. */
export function authenticationRetryDelay(
  attempt: number,
  baseMs: number,
  random: () => number,
): number {
  const window = Math.min(300_000, baseMs * 2 ** Math.min(attempt, 30));
  return Math.floor(window * (0.5 + 0.5 * Math.max(0, Math.min(1, random()))));
}

/** SSH diagnostics may be wrapped by a probe or a deferred subscription. */
export function isSshAuthenticationFailure(error: unknown): boolean {
  const seen = new Set<unknown>();
  while (error instanceof Error && !seen.has(error)) {
    seen.add(error);
    if (
      (error as Error & { kind?: string }).kind === "authentication" ||
      /permission denied|authentication failed|no supported authentication methods|too many authentication failures|passphrase|agent refused|agent failure|signing failed|could not open a connection to your authentication agent/i.test(
        error.message,
      )
    )
      return true;
    error = error.cause;
  }
  return false;
}
