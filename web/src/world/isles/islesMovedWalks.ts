/**
 * Who walks to a new office: an agent World now shows in another room than
 * the one it was last shown in, whoever moved it and from wherever (this
 * view, Town, the CLI, another browser). It is the same agent only while its
 * connection, runtime generation and terminal are; the first look, a
 * reconnect and a new agent walk nowhere here. Pure: useIslesArrivals.ts
 * finds the way between the doors.
 */

type MovedAgent = {
  key: string;
  roomKey: string;
  stale: boolean;
  currentTerminalRef: {
    connectionId: string;
    generation: number;
    nativeId: string;
  };
};

/** One agent on its way from its old room's door to its new one's. */
export type IslesMovedWalk = {
  agentKey: string;
  from: string;
  to: string;
  begin: number;
  end: number;
};

export class IslesMovedWalks {
  walks: readonly IslesMovedWalk[] = [];
  /** Each terminal's room as World last showed it. */
  private rooms: ReadonlyMap<string, string> | null = null;

  /**
   * Takes the agents as published at `now`. `walkMs` is the way between two
   * rooms' doors, null with none; `still` moves them at once. Returns
   * whether the walks changed.
   */
  update(
    agents: Iterable<MovedAgent>,
    walkMs: (from: string, to: string) => number | null,
    now: number,
    still: boolean,
  ): boolean {
    const rooms = new Map<string, string>();
    const here = new Map<string, string>();
    const started: IslesMovedWalk[] = [];
    for (const agent of agents) {
      const ref = agent.currentTerminalRef;
      const id = `${ref.connectionId}\0${ref.generation}\0${ref.nativeId}`;
      const from = this.rooms?.get(id);
      // A stale agent's room is what was last known: not news.
      rooms.set(id, agent.stale && from ? from : agent.roomKey);
      here.set(agent.key, agent.roomKey);
      if (still || agent.stale || !from || from === agent.roomKey) continue;
      const ms = walkMs(from, agent.roomKey);
      if (ms !== null)
        started.push({
          agentKey: agent.key,
          from,
          to: agent.roomKey,
          begin: now,
          end: now + ms,
        });
    }
    this.rooms = rooms;
    // One that arrived, ended or was moved again on its way is done with it.
    const kept = still
      ? []
      : this.walks.filter(
          (walk) => now < walk.end && here.get(walk.agentKey) === walk.to,
        );
    const changed = started.length > 0 || kept.length !== this.walks.length;
    if (changed) this.walks = [...kept, ...started];
    return changed;
  }

  /** When the next one arrives, or null. */
  nextChange() {
    return this.walks.length
      ? Math.min(...this.walks.map(({ end }) => end))
      : null;
  }
}
