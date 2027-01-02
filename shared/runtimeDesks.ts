import { publishedStatus, type WorldAgentStatus } from "./agentStatus";
import type { RuntimeAbility } from "./runtimeAbilities";

/** Runtime observation does not require a terminal, tab, process or folder. */
export type RuntimeDesk = {
  id: string;
  label: string;
  room?: string;
  occupant: { id: string; program: string; harness?: string } | null;
  status: WorldAgentStatus;
  state_reason?: string;
  abilities: RuntimeAbility[];
  resources: {
    terminal?: { id: string };
    screen?: { id: string; occupant: string };
    conversation?: { namespace: string; id: string };
    folder?: { path: string };
  };
};

/** Wire validation preserves published facts; it never infers a missing resource. */
export function parseRuntimeDesks(value: unknown): RuntimeDesk[] | undefined {
  if (!Array.isArray(value) || value.length > 4096) return undefined;
  return value.filter(
    (desk): desk is RuntimeDesk =>
      !!desk &&
      typeof desk === "object" &&
      typeof desk.id === "string" &&
      typeof desk.label === "string" &&
      Array.isArray(desk.abilities) &&
      desk.resources &&
      typeof desk.resources === "object" &&
      (desk.occupant === null || typeof desk.occupant?.id === "string"),
  );
}
/** A retained source is unknown until it is current again, as terminal desks are. */
export function publishedDesks(
  desks: readonly RuntimeDesk[],
  stale: boolean,
): RuntimeDesk[] {
  return desks.map((desk) => {
    if (!stale) return desk;
    const resources = { ...desk.resources };
    delete resources.screen;
    return {
      ...desk,
      status: publishedStatus(desk.status, true),
      abilities: [],
      resources,
    };
  });
}
