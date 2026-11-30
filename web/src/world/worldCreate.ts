import { bridge } from "../api";
import type { WorldCreated } from "../../../shared/worldCreated";

/** What `world.create` answers: the runtime's reply and what it made. */
export type WorldCreateResult = Record<string, unknown> & {
  created: WorldCreated;
};
type WorldCreate = (params: Record<string, unknown>) => Promise<unknown>;

const serviceCreate: WorldCreate = (params) =>
  // Folder check + endpoint creation from the browser's terminal session.
  bridge.call("world.create", params, 30_000, {
    owner: {
      connectionId: String(params.connection_id),
      generation: Number(params.connection_generation),
    },
  });
let create: WorldCreate = serviceCreate;

/**
 * Tests stand in for the World service here (store/testing/worldService.ts).
 * @internal
 */
export function createThroughWorldWith(stand: WorldCreate | null): void {
  create = stand ?? serviceCreate;
}

/**
 * Create a room or a tab through World (openspec world-one-object 11.2): one
 * `world.create` on the host's own connection and the generation the view
 * showed. The service runs it on that host's runtime, Herdr or herdr-core,
 * and records it in World's history; the reply names what it made.
 */
export async function createThroughWorld(
  target: { connectionId: string; generation: number },
  request:
    | {
        kind: "room";
        label?: string;
        /** A folder on the host; its terminals start there. */
        cwd?: string;
        focus?: boolean;
        browserSource?: unknown;
      }
    | {
        kind: "tab";
        workspaceId: string;
        label?: string;
        focus?: boolean;
        browserSource?: unknown;
        /** Name it "Tab N" for its number, as Herdr's own new tab. */
        numberedLabel?: boolean;
      },
): Promise<WorldCreateResult> {
  return (await create({
    connection_id: target.connectionId,
    connection_generation: target.generation,
    kind: request.kind,
    ...(request.kind === "tab"
      ? {
          workspace_id: request.workspaceId,
          ...(request.numberedLabel ? { numbered_label: true } : {}),
        }
      : request.cwd !== undefined
        ? { cwd: request.cwd }
        : {}),
    ...(request.label !== undefined ? { label: request.label } : {}),
    ...(request.focus !== undefined ? { focus: request.focus } : {}),
    ...(request.browserSource !== undefined
      ? { browser_source: request.browserSource }
      : {}),
  })) as WorldCreateResult;
}
