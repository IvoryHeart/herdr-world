import type {
  HerdrOfficeProjection,
  OfficeAgent,
  OfficeDesk,
  OfficePaneDevice,
  OfficeRoom,
} from "../herdrOfficeProjection";

/** Where an agent sits: its desk, and which of the desk's panes. */
export type OfficeSeatRef = { deskKey: string; seat: number };

/**
 * One Office projection indexed for a view (Town's model, the World
 * view's moves): its rooms, desks and panes by key, the agents of its
 * presented rooms (a stale one reads unknown) and each agent's seat.
 */
export function officeIndex(projection: HerdrOfficeProjection) {
  const rooms = new Map<string, OfficeRoom>();
  const desks = new Map<string, OfficeDesk>();
  const devices = new Map<string, OfficePaneDevice>();
  const agentSeats = new Map<string, OfficeSeatRef>();
  for (const room of projection.rooms) {
    rooms.set(room.key, room);
    for (const desk of room.desks) {
      desks.set(desk.key, desk);
      desk.paneDevices.forEach((device, seat) => {
        devices.set(device.key, device);
        if (device.agentKey && !agentSeats.has(device.agentKey))
          agentSeats.set(device.agentKey, { deskKey: desk.key, seat });
      });
    }
  }
  // One pass over the complete roster, keeping only agents of presented rooms.
  const agents = new Map<string, OfficeAgent>();
  const admit = (agent: OfficeAgent) => {
    if (!rooms.has(agent.roomKey) || agents.has(agent.key)) return;
    agents.set(
      agent.key,
      agent.stale ? { ...agent, semanticStatus: "unknown" as const } : agent,
    );
  };
  for (const entry of projection.roster) admit(entry.agent);
  for (const room of projection.rooms)
    for (const agent of room.roomAgents) admit(agent);
  for (const reception of projection.receptions)
    for (const agent of reception.waitingAgents) admit(agent);
  for (const agent of projection.barAgents) admit(agent);
  return { rooms, desks, devices, agents, agentSeats };
}
