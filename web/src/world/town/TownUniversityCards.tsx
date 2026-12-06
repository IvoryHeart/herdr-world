/**
 * The University's cards (openspec agent-university D3, D4, D9), loaded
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
  type HarnessServer,
  type HarnessSkill,
  HARNESS_ATTACH,
  hireNote,
  hireWarning,
  skillCopyTargets,
  type WorldHostHarnesses,
} from "../../../../shared/hostHarnesses";
import {
  hireReachNote,
  type TownSection,
  townSectionRefusal,
} from "../../../../shared/townSections";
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
import { copySkillThroughWorld } from "../colleges";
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
  section,
  onHired,
  onCollege,
}: {
  profile: AgentProfile;
  world: WorldObject;
  host: WorldHostHarnesses | null;
  /** The section hired from: its host is the destination (towns-per-host D2). */
  section?: TownSection | null;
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
  const warning =
    townSectionRefusal(section, "hire") ?? hireWarning(profile, host);
  const note = warning ? null : hireNote(profile, host);
  const reach = space
    ? hireReachNote(section, space.coreControl ? "herdr-core" : "herdr")
    : null;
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
      // Created but not ready: stopped on a question, or still starting.
      // World publishes a waiting agent as blocked, so its desk and Needs
      // you show it; the toast says where and opens it.
      const created = launchCreatedTerminal(result);
      if (created) {
        store.notify({
          kind: "info",
          message: `${result.agent_name ?? profile.name} started in ${target.workspaceLabel} but is not ready yet. If it asks a question, its desk and Needs you show it.`,
          ...(result.message ? { detail: result.message } : {}),
          ...(result.pane_id
            ? {
                actionLabel: `Open ${result.agent_name ?? profile.name}`,
                actionConnectionId: target.connectionId,
                actionRuntimeGeneration: target.generation,
                actionWorkspaceId: target.workspaceId,
                actionPaneId: result.pane_id,
                actionTerminalId: created,
              }
            : {}),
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
      {reach && !warning ? (
        <p className="town-university-note" role="note" data-reach="">
          {reach}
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
        {(host?.harnesses.map((each) => each.harness) ?? ATTACH_HARNESSES).map(
          (harness) => {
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
          },
        )}
      </ul>
    </div>
  );
}

/** Where a harness defines a skill, in the Library's words. */
const SKILL_WHERE: Record<HarnessSkill["source"], string> = {
  repository: "project",
  user: "user",
  shared: "user (shared folder)",
  plugin: "plugin",
  "built-in": "built-in",
};
/** Where a harness defines an MCP server, in the Laboratory's words. */
const SERVER_WHERE: Record<HarnessServer["scope"], string> = {
  user: "user",
  local: "project (local)",
  project: "project",
  plugin: "plugin",
  connector: "connector",
};

type ShelfItem = {
  key: string;
  name: string;
  /** The Library's skill, which can be copied to another harness. */
  skill?: HarnessSkill;
  where: string;
  /** Why no agent can have it, or null when it can be turned on. */
  blocked: string | null;
};

/**
 * One college's shelf, the Library's skills or the Laboratory's MCP
 * servers: what this harness has on this host and where each is defined,
 * and for each agent hired from it whether it gets that one. Turning one on
 * or off saves that agent's profile through World; at its next start World
 * gives it only what is on, through the harness's own per-launch options.
 * World never edits the harness's own files here; the Library's **Copy to**
 * copies a skill into another installed harness's own skill folder through
 * World (D12), never over an existing one.
 */
function TownUniversityShelf({
  host,
  college,
  profiles,
  kind,
}: {
  host: WorldHostHarnesses;
  college: HostHarness;
  profiles: readonly AgentProfile[];
  kind: "skills" | "mcp_servers";
}) {
  const attach = HARNESS_ATTACH[college.harness];
  const can = kind === "skills" ? attach.skills : attach.mcp;
  const noun = kind === "skills" ? "skills" : "MCP servers";
  const items: ShelfItem[] =
    kind === "skills"
      ? college.skills.map((skill) => ({
          key: `${skill.source}:${skill.name}`,
          name: skill.name,
          skill,
          where: SKILL_WHERE[skill.source],
          blocked: null,
        }))
      : college.servers.map((server) => ({
          key: `${server.scope}:${server.name}`,
          name: server.name,
          where: `${SERVER_WHERE[server.scope]} · ${server.transport}`,
          blocked:
            server.state === "enabled" || server.state === "disabled"
              ? null
              : server.state.replace(/-/g, " "),
        }));
  const students = profiles.filter(
    (profile) => profile.harness === college.harness,
  );
  const [busy, setBusy] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );
  const turn = async (student: AgentProfile, name: string) => {
    const at = `${student.id}\n${name}`;
    if (busy) return;
    setBusy(at);
    const had = student[kind];
    try {
      await saveProfile({
        ...student,
        [kind]: had.includes(name)
          ? had.filter((each) => each !== name)
          : [...had, name],
      });
    } catch (cause) {
      store.notify({
        kind: "error",
        message: cause instanceof Error ? cause.message : String(cause),
      });
    } finally {
      if (live.current) setBusy(null);
    }
  };
  const canTurn = can.state === "supported" && !host.stale;
  const read = host.stale
    ? null
    : { generation: host.generation, harnesses: host.harnesses };
  const copyTargets = (skill: HarnessSkill) =>
    skillCopyTargets(
      { ...skill, harness: college.harness, generation: host.generation },
      read,
    );
  const copy = async (skill: HarnessSkill, to: AttachHarness) => {
    if (busy) return;
    setBusy(`copy\n${skill.name}\n${to}`);
    try {
      const outcome = await copySkillThroughWorld(
        host,
        { harness: college.harness, ...skill },
        to,
      );
      const into = HARNESS_ATTACH[to];
      store.notify(
        outcome.state === "taught"
          ? {
              kind: "info",
              message: `Copied ${skill.name} to ${into.label}, in ${into.teach.folder}/${skill.name}.`,
            }
          : {
              kind: "error",
              message: `Did not copy ${skill.name} to ${into.label}.`,
              ...(outcome.detail ? { detail: outcome.detail } : {}),
            },
      );
    } catch (cause) {
      store.notify({
        kind: "error",
        message: cause instanceof Error ? cause.message : String(cause),
      });
    } finally {
      if (live.current) setBusy(null);
    }
  };
  return (
    <div className="town-university-shelf">
      {can.state === "supported" ? null : (
        <p className="town-university-note" role="note">
          Turning {noun} on per agent is {can.state.replace(/-/g, " ")} for{" "}
          {attach.label}: {can.reason}
        </p>
      )}
      {!items.length ? (
        <p className="town-university-note">
          {attach.label} has no {noun} on this host.
        </p>
      ) : canTurn && !students.length ? (
        <p className="town-university-note">
          Enrol an agent to choose which {noun} it gets.
        </p>
      ) : null}
      <ul className="town-university-list">
        {items.map((item) => (
          <li key={item.key} className="town-university-shelf-item">
            <span>
              {item.name} <small>· {item.where}</small>
              {item.blocked ? <small> · {item.blocked}</small> : null}
            </span>
            {canTurn && students.length ? (
              <span
                className="town-university-actions"
                role="group"
                aria-label={`Agents with ${item.name}`}
              >
                {students.map((student) => (
                  <button
                    key={student.id}
                    type="button"
                    aria-pressed={student[kind].includes(item.name)}
                    aria-label={`${item.name} for ${student.name}`}
                    title={
                      item.blocked && !student[kind].includes(item.name)
                        ? `${item.name} is ${item.blocked}`
                        : undefined
                    }
                    disabled={
                      busy !== null ||
                      (item.blocked !== null &&
                        !student[kind].includes(item.name))
                    }
                    onClick={() => void turn(student, item.name)}
                  >
                    {student.name}
                  </button>
                ))}
              </span>
            ) : null}
            {item.skill ? (
              <CopyTo
                skill={item.skill}
                targets={copyTargets(item.skill)}
                busy={busy !== null}
                onCopy={(to) => void copy(item.skill as HarnessSkill, to)}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * A Library skill's one **Copy to…** button. It opens a chooser listing
 * every other harness World publishes on this host by its harness name: the
 * ones World would copy the skill to can be chosen, and each of the others
 * says in a short note why not (not installed, reads the same folder,
 * already has a skill of that name, copying planned). Choose one, confirm.
 */
function CopyTo({
  skill,
  targets,
  busy,
  onCopy,
}: {
  skill: HarnessSkill;
  targets: { harness: AttachHarness; refused: string | null }[];
  busy: boolean;
  onCopy(to: AttachHarness): void;
}) {
  const eligible = targets.filter((target) => target.refused === null);
  const only = eligible.length === 1 ? eligible[0]!.harness : null;
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<AttachHarness | null>(null);
  if (!targets.length) return null;
  const chosen = eligible.some((target) => target.harness === picked)
    ? picked
    : only;
  const close = () => {
    setOpen(false);
    setPicked(null);
  };
  if (!open)
    return (
      <button
        type="button"
        className="town-university-copy-open"
        aria-expanded={false}
        aria-label={`Copy ${skill.name} to…`}
        disabled={busy}
        onClick={() => setOpen(true)}
      >
        Copy to…
      </button>
    );
  return (
    <fieldset className="town-university-copy">
      <legend>Copy {skill.name} to</legend>
      <ul className="town-university-copy-choices">
        {targets.map(({ harness, refused }) => (
          <li key={harness}>
            {refused === null ? (
              <label>
                <input
                  type="radio"
                  name={`copy-${skill.source}-${skill.name}`}
                  checked={chosen === harness}
                  onChange={() => setPicked(harness)}
                />{" "}
                {label(harness)}
              </label>
            ) : (
              <span className="town-university-copy-out">
                {label(harness)} <small>· {refused}</small>
              </span>
            )}
          </li>
        ))}
      </ul>
      {eligible.length ? null : (
        <p className="town-university-note">
          No other harness on this host can take a copy of {skill.name}.
        </p>
      )}
      <span className="town-university-actions">
        <button
          type="button"
          disabled={busy || chosen === null}
          onClick={() => {
            if (chosen === null) return;
            close();
            onCopy(chosen);
          }}
        >
          {chosen === null ? "Copy" : `Copy to ${label(chosen)}`}
        </button>
        <button type="button" onClick={close}>
          Cancel
        </button>
      </span>
    </fieldset>
  );
}

/**
 * A college's Library: the skills its harness has on this host, where each
 * is defined (project, user, shared folder, plugin, built-in), and which of
 * its agents get each one.
 */
export function TownUniversityLibrary(props: {
  host: WorldHostHarnesses;
  college: HostHarness;
  profiles: readonly AgentProfile[];
}) {
  return <TownUniversityShelf {...props} kind="skills" />;
}

/**
 * A college's Laboratory: the MCP servers its harness has on this host, by
 * name, where each is defined, transport and state, and which of its agents
 * get each one.
 */
export function TownUniversityLaboratory(props: {
  host: WorldHostHarnesses;
  college: HostHarness;
  profiles: readonly AgentProfile[];
}) {
  return <TownUniversityShelf {...props} kind="mcp_servers" />;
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
  section,
  onHired,
  onCollege,
}: {
  harness: AttachHarness;
  profiles: readonly AgentProfile[];
  world: WorldObject;
  host: WorldHostHarnesses | null;
  section?: TownSection | null;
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
          section={section}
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
