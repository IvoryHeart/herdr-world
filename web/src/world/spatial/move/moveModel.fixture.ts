import type { TownDropModel } from "./townDropRules";

/** One synthetic desk: its agents, and how many plain shells beside them. */
export type FixtureDesk = {
  key: string;
  agents?: string[];
  /** What its agents are doing; at rest unless given. */
  status?: "working" | "blocked";
  shells?: number;
  stale?: boolean;
  omitted?: number;
};

/**
 * A synthetic office as the move rules read it: rooms by key, each on a
 * connection ("a" unless given), with its desks and who sits at them.
 */
export function moveModel(
  rooms: Record<
    string,
    { host?: string; stale?: boolean; core?: boolean; desks: FixtureDesk[] }
  >,
  generation = 1,
): TownDropModel {
  const model = {
    rooms: new Map(),
    desks: new Map(),
    agents: new Map(),
    agentSeats: new Map(),
    deskPins: new Set<string>(),
  };
  for (const [roomKey, room] of Object.entries(rooms)) {
    const hostKey = room.host ?? "a";
    const core = room.core ? { coreOpen: true as const } : {};
    model.rooms.set(roomKey, {
      key: roomKey,
      hostKey,
      displayLabel: roomKey,
      canOpenInSpaces: !room.core,
      ...core,
      stale: room.stale ?? false,
      desks: room.desks.map(({ key }) => ({ key })),
      observedDeskCount: room.desks.length,
      omittedDeskCount: 0,
      workspaceRef: { connectionId: hostKey, generation, nativeId: roomKey },
    });
    for (const desk of room.desks) {
      const seated = desk.agents ?? [];
      const panes = [
        ...seated.map((agentKey) => ({ agentKey })),
        ...Array.from({ length: desk.shells ?? 0 }, () => ({})),
      ];
      model.desks.set(desk.key, {
        key: desk.key,
        hostKey,
        roomKey,
        displayLabel: desk.key,
        canOpenInSpaces: !room.core,
        ...core,
        stale: desk.stale ?? false,
        tabRef: { connectionId: hostKey, generation, nativeId: desk.key },
        paneDevices: panes,
        observedPaneCount: panes.length + (desk.omitted ?? 0),
        omittedPaneCount: desk.omitted ?? 0,
      });
      seated.forEach((key, seat) => {
        model.agentSeats.set(key, { deskKey: desk.key, seat });
        model.agents.set(key, {
          key,
          hostKey,
          roomKey,
          deskKey: desk.key,
          displayLabel: key,
          semanticStatus: desk.status ?? "idle",
          canOpenInSpaces: !room.core,
          stale: desk.stale ?? false,
          currentTerminalRef: {
            connectionId: hostKey,
            generation,
            nativeId: `term-${key}`,
          },
        });
      });
    }
  }
  return model as unknown as TownDropModel;
}
