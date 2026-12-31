/**
 * The University's cards (openspec agent-university D3, D4, D9), loaded
 * when the first opens: the hire card, + New agent's harness choice, one
 * harness's panel (its status, Skills with Copy to…, MCP servers with Add
 * server…, and its saved agents), and Not installed. Standard controls,
 * labelled in plain words. Every fact comes from the published World object
 * (`harnesses` in world.snapshot) and the saved profiles; every change goes
 * through World (world.launch, world.command, the profile write path). A
 * card's drafts and open menus are this browser's presentation.
 */

import { harnessEntry } from "../../../../../shared/harnessRegistry";
import { useEffect, useRef, useState } from "react";
import {
  AGENT_NAME,
  type AgentProfile,
  agentNameFor,
  fillBrief,
  PROFILE_LIMITS,
  STARTER_PROFILES,
} from "../../../../../shared/agentProfile";
import { harnessName } from "../../../../../shared/harnessLabels";
import {
  hireNote,
  SERVER_SCOPE_TEXT,
  SERVER_STATE_TEXT,
  SKILL_SOURCE_TEXT,
  skillCopyTargets,
} from "../../../../../shared/harnessAttachments";
import {
  type HostHarness,
  type HarnessSkill,
  harnessInstalled,
  harnessStatusText,
  hireWarning,
  hostHarness,
  type WorldHostHarnesses,
} from "../../../../../shared/hostHarnesses";
import {
  hireReachNote,
  type TownSection,
  townSectionRefusal,
} from "../../../../../shared/townSections";
import { copyTextWithFeedback } from "../../../copyText";
import { store } from "../../../store";
import {
  type LaunchTarget,
  launchAgent,
  openHarnessLogin,
  openProfileEditor,
  saveProfile,
} from "../../agentProfiles";
import {
  launchConfirmedTerminal,
  launchCreatedTerminal,
} from "../../agentStarts";
import { resumeRooms } from "../apartments/ResumeAgents";
import { copySkillThroughWorld } from "../../colleges";
import type { WorldObject, WorldSpaceObject } from "../../worldObject";
import "./universityCards.css";
import { UNIVERSITY_FULL } from "./universityText";

/** A confirmed hire: the terminal World started, on its room's host. */
export type UniversityHired = {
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
export function universityRooms(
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

const label = harnessName;

/**
 * The hire card: a first assignment, a room on the University's host, and
 * **Hire and start** (the room is chosen just above). A start World already
 * knows it would refuse reads **Can't hire** with why; a refused start shows
 * its reason with **Log in**, **Open <harness>** and **Edit agent**, and
 * nobody leaves.
 */
export function UniversityHire({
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
  onHired(hired: UniversityHired): void;
  onCollege(harness: string): void;
}) {
  const spaces = universityRooms(world, host);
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
  const loggedOut = hostHarness(host, profile.harness)?.state === "logged-out";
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
              Open {label(profile.harness)}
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
        {warning ? "Can't hire" : busy ? "Starting…" : "Hire and start"}
      </button>
      <button
        type="button"
        className="town-university-link"
        onClick={() => openProfileEditor(profile.id)}
      >
        Edit agent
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

/** + New agent: which harness the new agent uses, installed ones first. */
export function UniversityNewAgent({
  profiles,
  host,
}: {
  profiles: readonly AgentProfile[];
  host: WorldHostHarnesses | null;
}) {
  const [busy, setBusy] = useState(false);
  const rows = host?.harnesses ?? [];
  const installed = rows.filter((row) => harnessInstalled(row.state));
  const others = rows.filter((row) => !harnessInstalled(row.state));
  const choice = (row: HostHarness) => (
    <li key={row.harness}>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void enrolNewAgent(row.harness, profiles).finally(() =>
            setBusy(false),
          );
        }}
      >
        {label(row.harness)} <small>· {harnessStatusText(row)}</small>
      </button>
    </li>
  );
  return (
    <div className="town-university-new">
      <p>Which harness does it use?</p>
      {installed.length ? (
        <ul className="town-university-list">{installed.map(choice)}</ul>
      ) : (
        <p className="town-university-note">
          {host
            ? "No harness is installed on this host."
            : "World has not read this host's harnesses yet."}
        </p>
      )}
      {others.length ? (
        <details className="town-university-more">
          <summary>Not installed ({others.length})</summary>
          <ul className="town-university-list">{others.map(choice)}</ul>
        </details>
      ) : null}
    </div>
  );
}

const usedBy = (
  profiles: readonly AgentProfile[],
  harness: string,
  kind: "skills" | "mcp_servers",
  name: string,
) =>
  profiles
    .filter((each) => each.harness === harness && each[kind].includes(name))
    .map((each) => each.name);

const usedText = (names: readonly string[]) =>
  names.length ? `Used by ${names.join(", ")}` : "Not used by a saved agent";

/**
 * A row's facts: in full ("Your skills folder · Used by Builder"), or, in a
 * compact panel, as the prototype's college card has them, its users or
 * "unused" (a server: its state), the full line on hover.
 */
function RowFacts({
  compact,
  full,
  short,
}: {
  compact: boolean;
  full: string;
  short: string;
}) {
  return compact ? <small title={full}>{short}</small> : <small>{full}</small>;
}

/** The harness folder a skill or server comes from, before its facts. */
const folderText = (folder?: { label: string }) =>
  folder ? `${folder.label} · ` : "";

/** Live while mounted: a card's async work never updates it after closing. */
function useLive() {
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );
  return live;
}

/**
 * One harness on this host, the University's one panel for it (a floor's
 * sign and each of its rooms open it): whether it is installed and signed
 * in, its **Skills** (where each comes from, which saved agents use it, and
 * one **Copy to…**), its **MCP servers** (where each is defined, its state,
 * who uses it, and **Add server…** with the harness's own command), and its
 * **Saved agents** (Edit, Hire, + New agent). Which saved agent gets which
 * skill or server is chosen in that agent's editor, never here.
 */
export function UniversityHarness({
  host,
  row,
  profiles,
  world,
  section,
  focus,
  compact = false,
  hostName = null,
  onHired,
  onCollege,
}: {
  host: WorldHostHarnesses;
  row: HostHarness;
  profiles: readonly AgentProfile[];
  world: WorldObject;
  section?: TownSection | null;
  /** The part the user opened it from: its heading is scrolled to. */
  focus?: "skills" | "mcp" | "agents";
  /**
   * The World view's docked panel, as the prototype's college card: its
   * state and host on a bar, the rooms' names over their lists and one
   * short fact a row.
   */
  compact?: boolean;
  /** The host the colleges describe, on the compact panel's bar. */
  hostName?: string | null;
  onHired(profile: AgentProfile, hired: UniversityHired): void;
  onCollege(harness: string): void;
}) {
  const name = label(row.harness);
  const focused = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    focused.current?.scrollIntoView?.({ block: "start" });
  }, []);
  const ref = (part: "skills" | "mcp" | "agents") =>
    focus === part ? focused : undefined;
  const spaces = universityRooms(world, host);
  return (
    <div className="town-university-harness" data-harness={row.harness}>
      <p className="town-university-status" data-state={row.state}>
        <b>
          {harnessStatusText(row)}
          {compact && hostName ? ` · ${hostName}` : ""}
        </b>
        {row.state === "logged-out" ? (
          <button
            type="button"
            onClick={() => void logIn(spaces[0], row.harness)}
          >
            Log in
          </button>
        ) : null}
      </p>
      {host.stale ? (
        <p className="town-university-note" role="note">
          {host.stale.message} This shows World's last read; actions wait for a
          fresh one.
        </p>
      ) : null}
      <h4 ref={ref("skills")}>
        {compact ? "Library · skills" : `Skills (${row.skills.length})`}
      </h4>
      <UniversitySkills
        host={host}
        row={row}
        profiles={profiles}
        compact={compact}
      />
      <h4 ref={ref("mcp")}>
        {compact
          ? "Laboratory · MCP servers"
          : `MCP servers (${row.servers.length})`}
      </h4>
      <UniversityServers row={row} profiles={profiles} compact={compact} />
      <h4>{compact ? "Lecture hall" : "Models"}</h4>
      <UniversityModels harness={row.harness} />
      <h4 ref={ref("agents")}>
        Saved agents ({profiles.filter((p) => p.harness === row.harness).length}
        )
      </h4>
      <UniversityAgents
        harness={row.harness}
        profiles={profiles}
        world={world}
        host={host}
        section={section}
        onHired={onHired}
        onCollege={onCollege}
      />
      <p className="town-university-note">
        Choose which skills and MCP servers each saved agent gets in its editor
        (Edit). {name} keeps its own files; World only reads them.
      </p>
    </div>
  );
}

/**
 * The Lecture hall's board: the models, efforts and permission modes World
 * maps when it starts this harness, from World's one harness registry.
 */
function UniversityModels({ harness }: { harness: string }) {
  const launch = harnessEntry(harness).launch;
  const lines = launch
    ? [
        ["Models", launch.models],
        ["Efforts", launch.efforts],
        ["Permission modes", launch.permissions.map(([mode]) => mode)],
      ].filter(([, list]) => list.length > 0)
    : [];
  if (!lines.length)
    return (
      <p className="town-university-note">
        Uses {harnessName(harness)}'s own model and settings.
      </p>
    );
  return (
    <>
      {lines.map(([what, list]) => (
        <p key={what as string} className="town-university-note">
          {what}: {(list as readonly string[]).join(", ")}
        </p>
      ))}
    </>
  );
}

/** A harness's skills: where each comes from, who uses it, Copy to…. */
function UniversitySkills({
  host,
  row,
  profiles,
  compact,
}: {
  host: WorldHostHarnesses;
  row: HostHarness;
  profiles: readonly AgentProfile[];
  compact: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const live = useLive();
  const read = host.stale
    ? null
    : { generation: host.generation, harnesses: host.harnesses };
  const copy = async (skill: HarnessSkill, to: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const outcome = await copySkillThroughWorld(
        host,
        { harness: row.harness, ...skill },
        to,
      );
      const folder = hostHarness(host, to)?.supports.skill_folder.path;
      store.notify(
        outcome.state === "taught"
          ? {
              kind: "info",
              message: `Copied ${skill.name} to ${label(to)}${folder ? `, in ${folder}/${skill.name}` : ""}.`,
            }
          : {
              kind: "error",
              message: `Did not copy ${skill.name} to ${label(to)}.`,
              ...(outcome.detail ? { detail: outcome.detail } : {}),
            },
      );
    } catch (cause) {
      store.notify({
        kind: "error",
        message: cause instanceof Error ? cause.message : String(cause),
      });
    } finally {
      if (live.current) setBusy(false);
    }
  };
  const can = row.supports.skills;
  return (
    <>
      {can.state === "supported" ? null : (
        <p className="town-university-note" role="note">
          World can't give {label(row.harness)} a chosen set of skills per
          launch yet: {can.reason}
        </p>
      )}
      {row.skills.length ? (
        <ul className="town-university-list">
          {row.skills.map((skill) => (
            <li
              key={`${skill.folder?.key}:${skill.source}:${skill.name}`}
              className="town-university-item"
            >
              <span>
                <b>{skill.name}</b>
                <RowFacts
                  compact={compact}
                  full={`${folderText(skill.folder)}${SKILL_SOURCE_TEXT[skill.source]} · ${usedText(usedBy(profiles, row.harness, "skills", skill.name))}`}
                  short={`${folderText(skill.folder)}${
                    usedBy(profiles, row.harness, "skills", skill.name).join(
                      ", ",
                    ) || "unused"
                  }`}
                />
              </span>
              <CopyTo
                skill={skill}
                targets={skillCopyTargets(
                  {
                    ...skill,
                    harness: row.harness,
                    generation: host.generation,
                  },
                  read,
                )}
                busy={busy}
                onCopy={(to) => void copy(skill, to)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="town-university-note">
          {label(row.harness)} has no skills on this host.
        </p>
      )}
    </>
  );
}

/**
 * A skill's one **Copy to…** menu: the other harnesses installed on this
 * host, by name; one World would copy it to copies on a press, and each of
 * the others is disabled with its one-line reason. Harnesses that are not
 * installed sit behind a collapsed Not installed line.
 */
function CopyTo({
  skill,
  targets,
  busy,
  onCopy,
}: {
  skill: HarnessSkill;
  targets: ReturnType<typeof skillCopyTargets>;
  busy: boolean;
  onCopy(to: string): void;
}) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>("button")?.focus();
  }, [open]);
  if (skill.source === "repository")
    return (
      <small className="town-university-aside">
        A project's skill stays with its project
      </small>
    );
  return (
    <span className="town-university-copy">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Copy ${skill.name} to another harness`}
        disabled={busy}
        onClick={() => setOpen(!open)}
      >
        Copy to…
      </button>
      {open ? (
        <div
          ref={menu}
          className="town-university-copy-menu"
          role="group"
          aria-label={`Copy ${skill.name} to`}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              setOpen(false);
            }
          }}
        >
          <b>Copy {skill.name} to</b>
          {targets.installed.length ? (
            <ul>
              {targets.installed.map(({ harness, refused }) => (
                <li key={harness}>
                  <button
                    type="button"
                    disabled={busy || refused !== null}
                    onClick={() => {
                      setOpen(false);
                      onCopy(harness);
                    }}
                  >
                    {label(harness)}
                  </button>
                  {refused ? <small>{refused}</small> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="town-university-note">
              No other harness is installed on this host.
            </p>
          )}
          {targets.notInstalled.length ? (
            <details>
              <summary>Not installed ({targets.notInstalled.length})</summary>
              <p className="town-university-note">
                {targets.notInstalled.map(label).join(", ")}
              </p>
            </details>
          ) : null}
          <button type="button" onClick={() => setOpen(false)}>
            Cancel
          </button>
        </div>
      ) : null}
    </span>
  );
}

/**
 * A harness's MCP servers: where each is defined, its state and who uses
 * it, and **Add server…**: the harness's own command to run on the host
 * (World never adds or edits a server), or why World has none for it.
 */
function UniversityServers({
  row,
  profiles,
  compact,
}: {
  row: HostHarness;
  profiles: readonly AgentProfile[];
  compact: boolean;
}) {
  const name = label(row.harness);
  const { mcp, mcp_add: add, mcp_where: where } = row.supports;
  return (
    <>
      {mcp.state === "supported" ? null : (
        <p className="town-university-note" role="note">
          World can't give {name} a chosen set of MCP servers per launch yet:{" "}
          {mcp.reason}
        </p>
      )}
      {row.servers.length ? (
        <ul className="town-university-list">
          {row.servers.map((server) => (
            <li
              key={`${server.folder?.key}:${server.scope}:${server.name}`}
              className="town-university-item"
              data-state={server.state}
            >
              <span>
                <b>{server.name}</b>
                <RowFacts
                  compact={compact}
                  full={`${folderText(server.folder)}${SERVER_SCOPE_TEXT[server.scope]} · ${server.transport} · ${SERVER_STATE_TEXT[server.state]} · ${usedText(usedBy(profiles, row.harness, "mcp_servers", server.name))}`}
                  short={`${folderText(server.folder)}${SERVER_STATE_TEXT[server.state].toLowerCase()}`}
                />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="town-university-note">
          {name} has no MCP servers on this host
          {where ? ` (it keeps them in ${where})` : ""}.
        </p>
      )}
      <details className="town-university-add">
        <summary>Add server…</summary>
        {add.command !== null ? (
          <>
            <p>
              Run {name}'s own command on this host, then World lists the new
              server here:
            </p>
            <span className="town-university-actions">
              <code>{add.command}</code>
              <button
                type="button"
                aria-label={`Copy ${name}'s add server command`}
                onClick={() => void copyTextWithFeedback(add.command ?? "")}
              >
                Copy
              </button>
            </span>
          </>
        ) : (
          <p>{add.reason}</p>
        )}
        {add.url ? (
          <a href={add.url} target="_blank" rel="noopener noreferrer">
            {name}'s MCP documentation
          </a>
        ) : (
          <p>World knows no link to {name}'s documentation.</p>
        )}
      </details>
    </>
  );
}

/** A harness's saved agents: Edit and Hire each, and + New agent. */
function UniversityAgents({
  harness,
  profiles,
  world,
  host,
  section,
  onHired,
  onCollege,
}: {
  harness: string;
  profiles: readonly AgentProfile[];
  world: WorldObject;
  host: WorldHostHarnesses | null;
  section?: TownSection | null;
  onHired(profile: AgentProfile, hired: UniversityHired): void;
  onCollege(harness: string): void;
}) {
  const agents = profiles.filter((each) => each.harness === harness);
  const [hiring, setHiring] = useState<string | null>(null);
  const full = profiles.length >= PROFILE_LIMITS.profiles;
  const hiringProfile = agents.find((each) => each.id === hiring);
  return (
    <>
      {agents.length ? (
        <ul className="town-university-list">
          {agents.map((agent) => (
            <li key={agent.id} className="town-university-item">
              <span>
                <b>{agent.name}</b>
              </span>
              <span className="town-university-actions">
                <button
                  type="button"
                  onClick={() => openProfileEditor(agent.id)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  aria-expanded={hiring === agent.id}
                  onClick={() =>
                    setHiring(hiring === agent.id ? null : agent.id)
                  }
                >
                  Hire
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="town-university-note">
          No saved agent uses {label(harness)} yet.
        </p>
      )}
      {hiringProfile ? (
        <UniversityHire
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
          {UNIVERSITY_FULL}.
        </p>
      ) : null}
      <button
        type="button"
        className="town-university-primary town-university-enrol"
        disabled={full}
        onClick={() => void enrolNewAgent(harness, profiles)}
      >
        + New agent with {label(harness)}
      </button>
    </>
  );
}

/**
 * Not installed: each harness World lists that is not installed on this
 * host, with how to install it from World's harness registry: a command to
 * copy, its install page, or its own documentation. World never installs.
 */
export function UniversityNotInstalled({
  harnesses,
}: {
  harnesses: readonly HostHarness[];
}) {
  return (
    <div className="town-university-others">
      <ul className="town-university-list">
        {harnesses.map((row) => {
          const { command, url } = row.supports.install;
          return (
            <li
              key={row.harness}
              data-harness={row.harness}
              className="town-university-item"
            >
              <span>
                <b>{label(row.harness)}</b>
              </span>
              {command ? (
                <span className="town-university-actions">
                  <code>{command}</code>
                  <button
                    type="button"
                    aria-label={`Copy ${label(row.harness)}'s install command`}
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
