/**
 * What the other person has open through a share right now (openspec
 * share-world, D15): each admitted call holds one session, and a revoke ends
 * every session of that share at once, whatever it was waiting for. A change
 * of scopes ends them too, so nothing goes on under what was allowed before.
 */
export type PeerSession = { signal: AbortSignal; close(): void };

export function createPeerSessions() {
  const open = new Map<string, Set<AbortController>>();
  /** Ends every session of one share; returns how many there were. */
  const end = (uid: string): number => {
    const held = [...(open.get(uid) ?? [])];
    open.delete(uid);
    for (const controller of held) controller.abort();
    return held.length;
  };
  return {
    open(uid: string): PeerSession {
      const controller = new AbortController();
      const held = open.get(uid) ?? new Set();
      held.add(controller);
      open.set(uid, held);
      return {
        signal: controller.signal,
        close() {
          held.delete(controller);
          if (held.size === 0 && open.get(uid) === held) open.delete(uid);
        },
      };
    },
    end,
    /** Ends everything, when World stops. */
    endAll() {
      for (const uid of [...open.keys()]) end(uid);
    },
  };
}

export type PeerSessions = ReturnType<typeof createPeerSessions>;
