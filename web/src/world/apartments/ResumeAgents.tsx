import { Play } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  type ApartmentResident,
  apartmentResumeArgs,
} from "../../../../shared/apartments";
import type { ApartmentPage } from "../../../../shared/apartmentPages";
import { store } from "../../store";
import { launchAgent, type LaunchTarget } from "../agentProfiles";
import { launchConfirmedTerminal, noteAgentStarted } from "../agentStarts";
import type { WorldObject, WorldSpaceObject } from "../worldObject";
import { useApartmentCounts, useApartmentPage } from "./useApartmentBlocks";
import { worldApartmentsStore } from "./useApartments";

/** Rooms that can start an agent on this resident's host. */
export function resumeRooms(
  world: Pick<WorldObject, "spaces" | "hosts">,
  resident: Pick<ApartmentResident, "connection_id">,
): WorldSpaceObject[] {
  return world.spaces.filter((space) => {
    if (space.connectionId !== resident.connection_id || space.stale)
      return false;
    if (space.actionable || space.coreControl) return true;
    const host = world.hosts.find(({ id }) => id === space.parentId);
    return (
      host?.connection.state === "ready" &&
      host.connection.generation === space.generation
    );
  });
}

/**
 * The away agents World can bring back now (world-agent-identity task 9.2):
 * each resident World names as an away agent's conversation, once per
 * agent (its newest), with a resume command and a room on its host — the
 * room it sat in when that room is still there, else the host's first.
 * @internal exported for the dialog's tests.
 */
export function awayAgentResumes(
  world: Pick<WorldObject, "spaces" | "hosts">,
  residents: readonly ApartmentResident[],
): { resident: ApartmentResident; room: WorldSpaceObject }[] {
  const newest = new Map<string, ApartmentResident>();
  for (const resident of residents) {
    const agent = resident.away_agent_id;
    if (!agent || !apartmentResumeArgs(resident)) continue;
    const known = newest.get(agent);
    if (!known || known.moved_out_at < resident.moved_out_at)
      newest.set(agent, resident);
  }
  return [...newest.values()].flatMap((resident) => {
    const rooms = resumeRooms(world, resident);
    const room =
      rooms.find(
        (space) =>
          space.label /* world-read-allow runtime_label: Published World projection */ ===
          resident.room,
      ) ?? rooms[0];
    return room ? [{ resident, room }] : [];
  });
}

/** A confirmed resume: the resident and the terminal World bound it to. */
type ResumeStarted = (
  resident: ApartmentResident,
  started: { connectionId: string; generation: number; terminalId: string },
) => void;

/**
 * "Resume agents": after a runtime restart its agents are away; one press
 * resumes each in a new terminal through `world.launch`, and World binds
 * the same agent to it (its own resume result). `onStarted`: resumed inside
 * a place open in Town, which walks each confirmed agent out of its flat to
 * the door and hands it to Town's arrival walk; otherwise each is noted as
 * started here.
 */
function useResumeAgents({
  world,
  connections = null,
  onDone,
  onStarted,
}: {
  world: WorldObject;
  connections?: readonly string[] | null;
  onDone(): void;
  onStarted?: ResumeStarted;
}) {
  // The away agents' first page, read only while World publishes some;
  // the rest are read page by page when Resume agents is pressed (#1740).
  // In one host's section, only that host's away agents (towns-per-host).
  const away = useApartmentCounts()?.away ?? 0;
  const host = connections ? { connections: [...connections] } : {};
  const first = useApartmentPage(away ? { away: true, ...host } : null).result;
  const resumes = useMemo(
    () => awayAgentResumes(world, first?.residents ?? []),
    [world, first],
  );
  // Away agents past the first page, offered until a press reads them.
  const later = first ? Math.max(0, first.found - first.residents.length) : 0;
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resumeAll = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const failed: string[] = [];
    let all = resumes;
    if (later && first)
      try {
        all = awayAgentResumes(world, await awayResidents(first, host));
      } catch (cause) {
        failed.push(cause instanceof Error ? cause.message : String(cause));
      }
    for (const { resident, room } of all) {
      const target: LaunchTarget = {
        connectionId: room.connectionId,
        generation: room.generation,
        workspaceId: room.nativeId,
        workspaceLabel:
          room.label /* world-read-allow runtime_label: Published World projection */,
        ...(room.coreControl ? { runtime: "herdr-core" as const } : {}),
      };
      try {
        const result = await launchAgent(target, {
          label: resident.name,
          text: "",
          resumeResident: resident.id,
        });
        const terminalId = launchConfirmedTerminal(result);
        if (!terminalId) {
          failed.push(
            `${resident.name}: ${result.message ?? "World could not confirm the resume."}`,
          );
          continue;
        }
        const started = {
          connectionId: target.connectionId,
          generation: target.generation,
          terminalId,
        };
        if (onStarted) onStarted(resident, started);
        else noteAgentStarted({ ...started, from: "elsewhere" });
      } catch (cause) {
        failed.push(
          `${resident.name}: ${cause instanceof Error ? cause.message : String(cause)}`,
        );
      }
    }
    const back = all.length - failed.length;
    if (back)
      store.notify({
        kind: "info",
        message: `${back} ${back === 1 ? "agent is" : "agents are"} back.`,
      });
    if (!mounted.current) return;
    setBusy(false);
    if (failed.length) setError(failed.join("\n"));
    else onDone();
  };
  return { shown: resumes.length + later, busy, error, resumeAll };
}

/**
 * Every away agent's resident: `first` and the pages after it, read one
 * bounded page at a time (shared/apartmentPages.ts).
 */
async function awayResidents(
  first: ApartmentPage,
  host: { connections?: string[] },
): Promise<ApartmentResident[]> {
  const residents = [...first.residents];
  let offset = first.offset + first.residents.length;
  // Each page holds one resident at least; the found count bounds the reads.
  for (let asked = 0; offset < first.found && asked <= first.found; asked++) {
    const page = await worldApartmentsStore().page({
      away: true,
      offset,
      ...host,
    });
    if (!page.residents.length) break;
    residents.push(...page.residents);
    offset = page.offset + page.residents.length;
  }
  return residents;
}

/** The away line with **Resume agents** (useResumeAgents), and its reasons. */
export function ResumeAgents(props: {
  world: WorldObject;
  /** One host's section's connections: only its away agents. */
  connections?: readonly string[] | null;
  onDone(): void;
  onStarted?: ResumeStarted;
}) {
  const { shown, busy, error, resumeAll } = useResumeAgents(props);
  if (!shown && !error) return null;

  return (
    <section className="apartments-resume-agents" aria-label="Away agents">
      {shown ? (
        <div className="apartments-resume">
          <span>
            {shown} {shown === 1 ? "agent is" : "agents are"} away
          </span>
          <button
            type="button"
            className="apartments-resume-button"
            disabled={busy}
            onClick={() => void resumeAll()}
          >
            <Play size={13} aria-hidden="true" /> Resume agents
          </button>
        </div>
      ) : null}
      {error ? (
        <p className="apartments-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
