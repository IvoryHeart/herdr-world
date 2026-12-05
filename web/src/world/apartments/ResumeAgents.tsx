import { Play } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  type ApartmentResident,
  apartmentResumeArgs,
} from "../../../../shared/apartments";
import { store } from "../../store";
import { launchAgent, type LaunchTarget } from "../agentProfiles";
import { launchConfirmedTerminal, noteAgentStarted } from "../agentStarts";
import type { WorldObject, WorldSpaceObject } from "../worldObject";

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
  residents,
  onDone,
  onStarted,
}: {
  world: WorldObject;
  residents: readonly ApartmentResident[];
  onDone(): void;
  onStarted?: ResumeStarted;
}) {
  const resumes = useMemo(
    () => awayAgentResumes(world, residents),
    [world, residents],
  );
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
    for (const { resident, room } of resumes) {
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
    const back = resumes.length - failed.length;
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
  return { resumes, busy, error, resumeAll };
}

/** The away line with **Resume agents** (useResumeAgents), and its reasons. */
export function ResumeAgents(props: {
  world: WorldObject;
  residents: readonly ApartmentResident[];
  onDone(): void;
  onStarted?: ResumeStarted;
}) {
  const { resumes, busy, error, resumeAll } = useResumeAgents(props);
  if (!resumes.length && !error) return null;

  return (
    <section className="apartments-resume-agents" aria-label="Away agents">
      {resumes.length ? (
        <div className="apartments-resume">
          <span>
            {resumes.length} {resumes.length === 1 ? "agent is" : "agents are"}{" "}
            away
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
