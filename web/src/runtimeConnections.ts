import type { ConnectionLifecycleState } from "./api";
import { runtimeDescriptor } from "../../shared/runtimeAbilities";

export type RuntimeConnectionSummary = {
  id: string;
  label: string;
  runtime: string;
  state: ConnectionLifecycleState;
  generation: number;
  is_default: boolean;
  read_only: boolean;
  type: "local" | "ssh";
  ssh_destination?: string;
  auto_connect: boolean;
  enabled?: boolean;
  tmux_socket_path?: string;
  error?: { message: string };
  support?: import("../../shared/runtimeAbilities").RuntimeDescriptor;
};
const states = new Set([
  "disconnected",
  "connecting",
  "ready",
  "reconnecting",
  "stopping",
  "error",
]);

/** Preserve the service catalogue, including registered kinds added after this browser. */
export function changedRuntimeConnections(
  previous: RuntimeConnectionSummary[] | undefined,
  reply: unknown,
): RuntimeConnectionSummary[] | undefined {
  const raw = (reply as { runtime_connections?: unknown } | null)
    ?.runtime_connections;
  if (!Array.isArray(raw)) return undefined;
  const rows = raw.flatMap((row): RuntimeConnectionSummary[] => {
    if (
      !row ||
      typeof row !== "object" ||
      typeof row.id !== "string" ||
      typeof row.label !== "string" ||
      !states.has(row.state) ||
      !Number.isSafeInteger(row.generation) ||
      !["local", "ssh"].includes(row.type)
    )
      return [];
    return [
      {
        ...row,
        runtime: typeof row.runtime === "string" ? row.runtime : "herdr",
      },
    ];
  });
  return JSON.stringify(previous) === JSON.stringify(rows) ? undefined : rows;
}
export const runtimeConnectionLabel = (row: RuntimeConnectionSummary) =>
  runtimeDescriptor(row.runtime)?.label ?? row.runtime;

let fixtureEnabled: boolean | undefined;
/** Testing switch is consumed once and removed from the page URL immediately. */
export function runtimeFixtureEnabled(): boolean {
  if (fixtureEnabled !== undefined) return fixtureEnabled;
  fixtureEnabled = false;
  if (typeof location === "undefined") return false;
  const url = new URL(location.href);
  if (url.searchParams.get("runtimeFixture") !== "tmux") return false;
  url.searchParams.delete("runtimeFixture");
  history.replaceState(history.state, "", url);
  return (fixtureEnabled = true);
}
