/**
 * The University's cards (openspec agent-university D3, D4, D9, D12), loaded
 * when the first opens: the hire card, + New agent's harness choice, a
 * college's Library, Laboratory and Lecture hall, a locked floor's Log
 * in, and Other harnesses. Every fact comes from the published World object and the saved
 * profiles; every change goes through World (world.launch, world.command,
 * the profile write path). A card's drafts are this browser's presentation.
 */

import { useEffect, useRef, useState } from "react";
import {
  AGENT_NAME,
  type AgentProfile,
  agentNameFor,
  fillBrief,
  HARNESS_CHOICES,
  PROFILE_LIMITS,
  STARTER_PROFILES,
} from "../../../../shared/agentProfile";
import {
  ATTACH_HARNESSES,
  type HostHarness,
  type AttachHarness,
  type HarnessSkill,
  HARNESS_ATTACH,
  hireNote,
  hireWarning,
  skillTeachRefusal,
  type WorldHostHarnesses,
} from "../../../../shared/hostHarnesses";
import { copyTextWithFeedback } from "../../copyText";
import { store } from "../../store";
import {
  type LaunchTarget,
  launchAgent,
  openHarnessLogin,
  openProfileEditor,
  saveProfile,
} from "../agentProfiles";
import { launchConfirmedTerminal, launchCreatedTerminal } from "../agentStarts";
import { resumeRooms } from "../apartments/ResumeAgents";
import { teachSkillThroughWorld } from "../colleges";
import type { WorldObject, WorldSpaceObject } from "../worldObject";
import { TOWN_UNIVERSITY_FULL } from "./townUniversityInside";

/** A confirmed hire: the terminal World started, on its room's host. */
export type TownUniversityHired = {
  connectionId: string;
  generation: number;
  terminalId: string;
};

const roomTarget = (space: WorldSpaceObject): LaunchTarget => ({
  connectionId: space.connectionId,
  generation: space.generation,
  workspaceId: space.nativeId,
  workspaceLabel: space.label,
  ...(space.coreControl ? { runtime: "herdr-core" as const } : {}),
});

/** The rooms an agent can start in on the University's host. */
export function townUniversityRooms(
  world: Pick<WorldObject, "spaces" | "hosts">,
  host: Pick<WorldHostHarnesses, "connection_id"> | null,
) {
  return host ? resumeRooms(world, { connection_id: host.connection_id }) : [];
}

/** Open the harness's own login in a small tab of the first room. */
async function logIn(space: WorldSpaceObject | undefined, harness: string) {
  if (!space) {
    store.notify({
      kind: "error",
      message: "No room on this host can open a login tab.",
    });
    return;
  }
  try {
    const { command } = await openHarnessLogin(roomTarget(space), harness);
    store.notify({
      kind: "info",
      message: `A login tab opened in ${space.label}. Run: ${command}`,
    });
  } catch (cause) {
    store.notify({
      kind: "error",
      message: cause instanceof Error ? cause.message : String(cause),
    });
  }
}

const label = (harness: string) =>
  HARNESS_ATTACH[harness as AttachHarness]?.label ?? harness;

/**
 * The hire card: a first assignment, a room on the University's host, and
 * **Hire and start in <room>**. A start World already knows it would refuse
 * reads **Can't hire** with why; a refused start shows its reason with
 * **Log in**, **Open the college** and **Edit agent**, and nobody leaves.
 */
export function TownUniversityHire({
  profile,
  world,
  host,
  onHired,
  onCollege,
}: {
  profile: AgentProfile;
  world: WorldObject;
  host: WorldHostHarnesses | null;
  onHired(hired: TownUniversityHired): void;
  onCollege(harness: string): void;
}) {
  const spaces = townUniversityRooms(world, host);
  const [roomId, setRoomId] = useState<string>("");
  const space =
    spaces.find((each) => each.id === roomId) ??
    spaces.find((each) => each.label === profile.home_room) ??
    spaces[0];
  const [task, setTask] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );
  const warning = hireWarning(profile, host);
  const note = warning ? null : hireNote(profile, host);
  const loggedOut =
    host?.harnesses.find((c) => c.harness === profile.harness)?.state ===
    "logged-out";
  const hire = async () => {
    if (!space || busy || warning) return;
    setBusy(true);
    setRefused(null);
    const target = roomTarget(space);
    const trimmed = task.trim();
    const text =
      profile.send_brief && (trimmed || !profile.brief.includes("{{task}}"))
        ? fillBrief(profile.brief, {
            name: agentNameFor(profile.name),
            task: trimmed,
            room: target.workspaceLabel,
            spawned_by: "you",
          })
        : trimmed;
    try {
      const result = await launchAgent(target, {
        profileId: profile.id,
        label: profile.name,
        text,
      });
      const confirmed = launchConfirmedTerminal(result);
      if (confirmed) {
        onHired({
          connectionId: target.connectionId,
          generation: target.generation,
          terminalId: confirmed,
        });
        return;
      }
      // Created but stopped on a question: its desk shows it waiting.
      if (launchCreatedTerminal(result)) {
        store.notify({
          kind: "info",
          message: result.message ?? `${profile.name} is starting.`,
        });
        return;
      }
      if (live.current)
        setRefused(result.message ?? `${profile.name} could not start.`);
    } catch (cause) {
      if (live.current)
        setRefused(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (live.current) setBusy(false);
    }
  };
  return (
    <form
      className="town-university-hire"
      onSubmit={(event) => {
        event.preventDefault();
        void hire();
      }}
    >
      <label>
        First assignment
        <textarea
          rows={3}
          value={task}
          maxLength={PROFILE_LIMITS.brief}
          placeholder="What should it do first? (optional)"
          onChange={(event) => setTask(event.currentTarget.value)}
        />
      </label>
      <label>
        Room
        <select
          value={space?.id ?? ""}
          disabled={!spaces.length}
          onChange={(event) => setRoomId(event.currentTarget.value)}
        >
          {spaces.length ? null : (
            <option value="">No room on this host</option>
          )}
          {spaces.map((each) => (
            <option key={each.id} value={each.id}>
              {each.label}
            </option>
          ))}
        </select>
      </label>
      {note ? (
        <p className="town-university-note" role="note">
          {note}
        </p>
      ) : null}
      {warning ? (
        <p className="town-university-warning" role="note">
          {warning}
        </p>
      ) : null}
      {warning || refused ? (
        <div
          className="town-university-refused"
          role={refused ? "alert" : undefined}
        >
          {refused ? <p>{refused}</p> : null}
          <div className="town-university-actions">
            {refused || loggedOut ? (
              <button
                type="button"
                onClick={() => void logIn(space, profile.harness)}
              >
                Log in
              </button>
            ) : null}
            <button type="button" onClick={() => onCollege(profile.harness)}>
              Open the college
            </button>
            <button type="button" onClick={() => openProfileEditor(profile.id)}>
              Edit agent
            </button>
          </div>
        </div>
      ) : null}
      <button
        type="submit"
        className="town-university-primary"
        disabled={!space || busy || Boolean(warning)}
      >
        {warning
          ? "Can't hire"
          : busy
            ? "Starting…"
            : `Hire and start in ${space?.label ?? "a room"}`}
      </button>
      <button
        type="button"
        className="town-university-link"
        onClick={() => onCollege(profile.harness)}
      >
        Change this agent in {label(profile.harness)}
      </button>
    </form>
  );
}

/**
 * A new diploma in a college: a copy of a starter with the harness set and
 * its model, effort and permission left to the harness, saved through World
 * and opened in the profile editor.
 */
export async function enrolNewAgent(
  harness: string,
  profiles: readonly AgentProfile[],
) {
  const starter =
    STARTER_PROFILES.find((each) => each.harness === harness) ??
    STARTER_PROFILES[1]!;
  const taken = new Set(profiles.map((each) => each.id));
  const name = `${label(harness)} agent`;
  const id = agentNameFor(name, taken);
  const profile: AgentProfile = {
    ...structuredClone(starter),
    id: AGENT_NAME.test(id) ? id : agentNameFor("agent", taken),
    name: name.slice(0, PROFILE_LIMITS.name),
    harness,
    model: "",
    effort: "",
    permission: "",
    skills: [],
    mcp_servers: [],
    tools: [],
    home_room: "",
  };
  delete profile.starter;
  try {
    await saveProfile(profile);
    openProfileEditor(profile.id);
  } catch (cause) {
    store.notify({
      kind: "error",
      message: cause instanceof Error ? cause.message : String(cause),
    });
  }
}

/** + New agent: which college the new agent studies at. */
export function TownUniversityNewAgent({
  profiles,
  host,
}: {
  profiles: readonly AgentProfile[];
  host: WorldHostHarnesses | null;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="town-university-new">
      <p>Which harness does it use?</p>
      <ul className="town-university-list">
        {ATTACH_HARNESSES.map((harness) => {
          const college = host?.harnesses.find((c) => c.harness === harness);
          const missing = college?.state === "not-installed";
          return (
            <li key={harness}>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void enrolNewAgent(harness, profiles).finally(() =>
                    setBusy(false),
                  );
                }}
              >
                {label(harness)}
                {missing ? <small> · not installed here</small> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * A college's Library: its skills by folder name and source, each with
 * **Teach at <college>** for the colleges World would teach it at (D12),
 * after a confirmation naming the source and the destination.
 */
export function TownUniversityLibrary({
  host,
  college,
}: {
  host: WorldHostHarnesses;
  college: HostHarness;
}) {
  const attach = HARNESS_ATTACH[college.harness];
  const [asked, setAsked] = useState<{
    skill: HarnessSkill;
    to: AttachHarness;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  if (attach.skills.state !== "supported" && !college.skills.length)
    return <p className="town-university-note">{attach.skills.reason}</p>;
  if (!college.skills.length)
    return <p className="town-university-note">No skills found here.</p>;
  const read = { generation: host.generation, harnesses: host.harnesses };
  const teachable = (skill: HarnessSkill) =>
    host.stale
      ? []
      : ATTACH_HARNESSES.filter(
          (to) =>
            !skillTeachRefusal(
              {
                ...skill,
                harness: college.harness,
                generation: host.generation,
              },
              to,
              read,
            ),
        );
  const teach = async () => {
    if (!asked || busy) return;
    setBusy(true);
    try {
      const outcome = await teachSkillThroughWorld(
        host,
        { harness: college.harness, ...asked.skill },
        asked.to,
      );
      setSaid(
        outcome.state === "taught"
          ? `${label(asked.to)} now reads ${asked.skill.name}.`
          : (outcome.detail ?? "World did not teach it."),
      );
      setAsked(null);
    } catch (cause) {
      setSaid(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="town-university-library">
      {said ? (
        <p className="town-university-note" role="status">
          {said}
        </p>
      ) : null}
      {asked ? (
        <div className="town-university-confirm" role="alertdialog">
          <p>
            Copy {asked.skill.name} from {attach.label} ({asked.skill.source})
            into {label(asked.to)}'s skill folder?
          </p>
          <div className="town-university-actions">
            <button type="button" disabled={busy} onClick={() => void teach()}>
              {busy ? "Teaching…" : `Teach at ${label(asked.to)}`}
            </button>
            <button type="button" onClick={() => setAsked(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      <ul className="town-university-list">
        {college.skills.map((skill) => (
          <li key={`${skill.source}:${skill.name}`}>
            <span>
              {skill.name} <small>· {skill.source}</small>
            </span>
            <span className="town-university-actions">
              {teachable(skill).map((to) => (
                <button
                  key={to}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setSaid(null);
                    setAsked({ skill, to });
                  }}
                >
                  Teach at {label(to)}
                </button>
              ))}
            </span>
          </li>
        ))}
      </ul>
      {ATTACH_HARNESSES.flatMap((to) => {
        const teach = HARNESS_ATTACH[to].teach;
        return teach.folder === null
          ? [
              <p key={to} className="town-university-note">
                Teaching at {label(to)} is planned: {teach.reason}
              </p>,
            ]
          : [];
      })}
    </div>
  );
}

/** A college's Laboratory: its MCP servers by name, transport, scope, state. */
export function TownUniversityLaboratory({
  college,
}: {
  college: HostHarness;
}) {
  const attach = HARNESS_ATTACH[college.harness];
  if (!college.servers.length)
    return (
      <p className="town-university-note">
        {attach.mcp.state === "supported"
          ? "No MCP servers found here."
          : attach.mcp.reason}
      </p>
    );
  return (
    <ul className="town-university-list">
      {college.servers.map((server) => (
        <li key={`${server.scope}:${server.name}`}>
          <span>{server.name}</span>
          <small>
            {server.transport} · {server.scope} ·{" "}
            {server.state.replace(/-/g, " ")}
          </small>
        </li>
      ))}
    </ul>
  );
}

/**
 * A college's Lecture hall: the blackboard (the models or efforts and
 * permission modes World maps, or "Uses <harness>'s own model and
 * settings"), its students with **Diploma** and **Hire**, and **Enrol**.
 */
export function TownUniversityLecture({
  harness,
  profiles,
  world,
  host,
  onHired,
  onCollege,
}: {
  harness: AttachHarness;
  profiles: readonly AgentProfile[];
  world: WorldObject;
  host: WorldHostHarnesses | null;
  onHired(profile: AgentProfile, hired: TownUniversityHired): void;
  onCollege(harness: string): void;
}) {
  const attach = HARNESS_ATTACH[harness];
  const choices = HARNESS_CHOICES[harness];
  const students = profiles.filter((each) => each.harness === harness);
  const [hiring, setHiring] = useState<string | null>(null);
  const full = profiles.length >= PROFILE_LIMITS.profiles;
  const hiringProfile = students.find((each) => each.id === hiring);
  return (
    <div className="town-university-lecture">
      <div className="town-university-blackboard">
        {!attach.mapping || !choices ? (
          <p>Uses {attach.label}'s own model and settings</p>
        ) : (
          <>
            {choices.models.length ? (
              <p>Models: {choices.models.join(", ")}</p>
            ) : null}
            {choices.efforts.length ? (
              <p>Efforts: {choices.efforts.join(", ")}</p>
            ) : null}
            {choices.permissions.length ? (
              <p>
                Permissions:{" "}
                {choices.permissions.map(([, text]) => text).join("; ")}
              </p>
            ) : null}
          </>
        )}
      </div>
      {students.length ? (
        <ul className="town-university-list">
          {students.map((student) => (
            <li key={student.id}>
              <span>{student.name}</span>
              <span className="town-university-actions">
                <button
                  type="button"
                  onClick={() => openProfileEditor(student.id)}
                >
                  Diploma
                </button>
                <button
                  type="button"
                  aria-expanded={hiring === student.id}
                  onClick={() =>
                    setHiring(hiring === student.id ? null : student.id)
                  }
                >
                  Hire
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="town-university-note">No students yet.</p>
      )}
      {hiringProfile ? (
        <TownUniversityHire
          key={hiringProfile.id}
          profile={hiringProfile}
          world={world}
          host={host}
          onHired={(hired) => onHired(hiringProfile, hired)}
          onCollege={onCollege}
        />
      ) : null}
      {full ? (
        <p className="town-university-note" role="note">
          {TOWN_UNIVERSITY_FULL}.
        </p>
      ) : null}
      <button
        type="button"
        className="town-university-primary town-university-enrol"
        disabled={full}
        onClick={() => void enrolNewAgent(harness, profiles)}
      >
        Enrol a new agent
      </button>
    </div>
  );
}

/** A locked floor: its harness is logged out on this host. */
export function TownUniversityLogin({
  harness,
  world,
  host,
}: {
  harness: AttachHarness;
  world: WorldObject;
  host: WorldHostHarnesses;
}) {
  const spaces = townUniversityRooms(world, host);
  return (
    <div>
      <p>{label(harness)} is logged out on this host.</p>
      <button type="button" onClick={() => void logIn(spaces[0], harness)}>
        Log in
      </button>
    </div>
  );
}

/**
 * Other harnesses: each harness World published as not installed on this
 * host, with how to install it from World's harness table: a command to
 * copy, its install page, or its own documentation. World never installs.
 */
export function TownUniversityOtherHarnesses({
  harnesses,
}: {
  harnesses: readonly AttachHarness[];
}) {
  return (
    <div className="town-university-others">
      <ul className="town-university-list">
        {harnesses.map((harness) => {
          const { command, url } = HARNESS_ATTACH[harness].install;
          return (
            <li key={harness} data-harness={harness}>
              <span>{label(harness)}</span>
              {command ? (
                <span className="town-university-actions">
                  <code>{command}</code>
                  <button
                    type="button"
                    aria-label={`Copy ${label(harness)}'s install command`}
                    onClick={() => void copyTextWithFeedback(command)}
                  >
                    Copy
                  </button>
                </span>
              ) : url ? (
                <a href={url} target="_blank" rel="noopener noreferrer">
                  Install: {url.replace(/^https:\/\//, "")}
                </a>
              ) : (
                <small>Install it from its documentation</small>
              )}
            </li>
          );
        })}
      </ul>
      <p className="town-university-note">
        Not installed on this host. World never runs an installer.
      </p>
    </div>
  );
}
