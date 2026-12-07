import { Copy, Play, Trash2 } from "lucide-react";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  agentNameFor,
  type AgentProfile,
  HARNESS_CHOICES,
} from "../../../shared/agentProfile";
import {
  harnessInstalled,
  harnessSupports,
  hostHarness,
  type WorldHostHarnesses,
} from "../../../shared/hostHarnesses";
import {
  diplomaDegree,
  harnessLabel,
  profileHarnessNote,
} from "./agentProfiles";
import { ProfileSprite } from "./ProfileSprite";
import { townCollegeColours } from "./town/townCollegeColours";
import type { WorldObject } from "./worldObject";

/** The editor's own fields the diploma lays out in its sections. */
export type ProfileDiplomaParts = {
  skills: ReactNode;
  servers: ReactNode;
  tools: ReactNode;
  colours: ReactNode;
  look: ReactNode;
  launch: ReactNode;
  foot: ReactNode;
};

/**
 * The University's diploma (agent-university D4, D8, D9; screen 5): the
 * whole profile on one certificate, every setting where the spec-stage
 * design had it, in Town's colours. ProfileEditor owns the draft and its
 * saving; this only lays it out.
 */
export function ProfileDiploma({
  draft,
  update,
  kinds,
  world,
  colleges,
  collegeHost,
  onHost,
  rooms,
  parts,
  saving,
  onGraduate,
  onDuplicate,
  onRemove,
}: {
  draft: AgentProfile;
  update(patch: Partial<AgentProfile>): void;
  /** World's published harnesses for the host, installed ones first. */
  kinds: readonly string[];
  world: WorldObject;
  colleges: readonly WorldHostHarnesses[];
  collegeHost: WorldHostHarnesses | null | undefined;
  onHost(connectionId: string): void;
  rooms: readonly string[];
  parts: ProfileDiplomaParts;
  saving: boolean;
  onGraduate(): void;
  onDuplicate(): void;
  onRemove(): void;
}) {
  const [removing, setRemoving] = useState(false);
  const keep = useRef<HTMLButtonElement>(null);
  // The question appears where Remove was pressed, in view, with Keep
  // focused: never below the fold.
  useEffect(() => {
    if (!removing) return;
    keep.current?.scrollIntoView?.({ block: "nearest" });
    keep.current?.focus();
  }, [removing]);
  const choices = HARNESS_CHOICES[draft.harness];
  const row = hostHarness(collegeHost, draft.harness);
  const attach = row?.supports ?? harnessSupports(draft.harness);
  const installed = (kind: string) => {
    const each = hostHarness(collegeHost, kind);
    return !each || harnessInstalled(each.state);
  };
  const section = (title: string, children: ReactNode, note?: ReactNode) => (
    <section className="profile-diploma-section" aria-label={title}>
      <h5>{title}</h5>
      {children}
      {note ? <small>{note}</small> : null}
    </section>
  );
  const chip = (
    key: string,
    text: string,
    pressed: boolean,
    onPick: () => void,
    title?: string,
  ) => (
    <button
      key={key}
      type="button"
      title={title}
      aria-pressed={pressed}
      onClick={onPick}
    >
      {text}
    </button>
  );
  const degree = diplomaDegree(draft);
  const crest = townCollegeColours(draft.harness).main;
  const ready = profileHarnessNote(draft.harness, collegeHost ?? null);
  const permissionHelp = choices?.permissions.find(
    ([mode]) => mode === draft.permission,
  )?.[1];
  const ranks = choices?.models.length
    ? "The model sets the rank: haiku Bachelor, sonnet Master, opus Doctor."
    : "The effort sets the rank: Bachelor, Master, Doctor.";
  const option = (kind: string) => (
    <option key={kind} value={kind}>
      {harnessLabel(kind)}
    </option>
  );
  return (
    <article
      className="profile-diploma"
      style={{ "--college": crest } as CSSProperties}
    >
      <header className="profile-diploma-head">
        <span className="profile-diploma-crest" aria-hidden="true" />
        <h4>Herdr World University</h4>
        <label className="profile-diploma-college">
          <select
            aria-label="Harness"
            value={draft.harness}
            onChange={(event) =>
              update({
                harness: event.target.value,
                model: "",
                effort: "",
                permission: "",
              })
            }
          >
            {kinds.filter(installed).map(option)}
            {kinds.some((kind) => !installed(kind)) ? (
              <optgroup label="Not installed on this host">
                {kinds.filter((kind) => !installed(kind)).map(option)}
              </optgroup>
            ) : null}
          </select>
        </label>
        {ready ? <small>{ready.text}</small> : null}
        <p className="profile-diploma-words">confers upon</p>
        <input
          className="profile-diploma-name"
          aria-label="Name"
          value={draft.name}
          maxLength={32}
          onChange={(event) => update({ name: event.target.value })}
        />
        <small>
          Herdr knows it as <code>{agentNameFor(draft.name)}</code>; a number is
          added if that name is taken.
        </small>
        {degree.rank ? (
          <>
            <p className="profile-diploma-words">the degree of</p>
            <p className="profile-diploma-degree">
              {degree.rank} of {degree.field}
            </p>
          </>
        ) : (
          <p className="profile-diploma-degree">
            {draft.name.trim() || "Unnamed"}, {degree.field}
          </p>
        )}
      </header>
      {choices ? (
        <>
          {section(
            "Model",
            <div className="profile-chips">
              {chip("default", "harness default", draft.model === "", () =>
                update({ model: "" }),
              )}
              {choices.models.map((model) =>
                chip(model, model, draft.model === model, () =>
                  update({ model }),
                ),
              )}
              <input
                aria-label="Another model"
                placeholder="another model"
                value={choices.models.includes(draft.model) ? "" : draft.model}
                onChange={(event) =>
                  update({ model: event.target.value.trim() })
                }
              />
            </div>,
            choices.models.length
              ? ranks
              : "The harness's default unless named.",
          )}
          {choices.efforts.length
            ? section(
                "Effort",
                <div className="profile-chips">
                  {chip("default", "harness default", draft.effort === "", () =>
                    update({ effort: "" }),
                  )}
                  {choices.efforts.map((effort) =>
                    chip(effort, effort, draft.effort === effort, () =>
                      update({ effort }),
                    ),
                  )}
                </div>,
                ranks,
              )
            : null}
          {section(
            "Permission",
            <div className="profile-chips">
              {chip("default", "harness default", draft.permission === "", () =>
                update({ permission: "" }),
              )}
              {choices.permissions.map(([mode, help]) =>
                chip(
                  mode,
                  mode,
                  draft.permission === mode,
                  () => update({ permission: mode }),
                  help,
                ),
              )}
            </div>,
            permissionHelp ?? "The harness's own default.",
          )}
        </>
      ) : (
        section(
          "Model and settings",
          <p className="profile-diploma-own">
            Uses {harnessLabel(draft.harness)}'s own model and settings.
          </p>,
          "World has no option mapping for this harness yet: it gets the role in its first prompt.",
        )
      )}
      {colleges.length > 1
        ? section(
            "Host",
            <select
              aria-label="Host"
              value={collegeHost?.connection_id ?? ""}
              onChange={(event) => onHost(event.currentTarget.value)}
            >
              {colleges.map((each) => (
                <option key={each.connection_id} value={each.connection_id}>
                  {world.hosts.find(
                    (h) => h.connectionId === each.connection_id,
                  )?.label ?? each.connection_id}
                </option>
              ))}
            </select>,
            "Whose skills and MCP servers are listed.",
          )
        : null}
      {section(
        "Skills",
        parts.skills,
        attach.skills.state === "supported"
          ? "Only the ticked skills attach at launch."
          : `World can't give ${harnessLabel(draft.harness)} a chosen set of skills per launch yet: ${attach.skills.reason}`,
      )}
      {section(
        "MCP servers",
        parts.servers,
        attach.mcp.state === "supported"
          ? "Only the ticked servers attach at launch; World never adds or edits a server."
          : `World can't give ${harnessLabel(draft.harness)} a chosen set of MCP servers per launch yet: ${attach.mcp.reason}`,
      )}
      {section(
        "Tools",
        parts.tools,
        "None chosen means the harness's own set.",
      )}
      {section(
        "Charge",
        <textarea
          aria-label="Role or persona"
          rows={4}
          value={draft.role}
          onChange={(event) => update({ role: event.target.value })}
        />,
        "How it works, not today's task; that is the brief.",
      )}
      {section(
        "Starting brief",
        <>
          <textarea
            aria-label="Starting brief"
            rows={5}
            value={draft.brief}
            onChange={(event) => update({ brief: event.target.value })}
          />
          <label className="profile-check">
            <input
              type="checkbox"
              checked={draft.send_brief}
              onChange={(event) => update({ send_brief: event.target.checked })}
            />
            Send it as the first prompt once the agent is ready
          </label>
        </>,
        <>
          Filled at launch: <code>{"{{name}}"}</code> <code>{"{{task}}"}</code>{" "}
          <code>{"{{room}}"}</code> <code>{"{{spawned_by}}"}</code>
        </>,
      )}
      {section(
        "Home room",
        <select
          aria-label="Home room"
          value={draft.home_room}
          onChange={(event) => update({ home_room: event.target.value })}
        >
          <option value="">Any room</option>
          {[...new Set([draft.home_room, ...rooms])]
            .filter(Boolean)
            .map((label) => (
              <option key={label} value={label}>
                {label}
              </option>
            ))}
        </select>,
        "New agents start here unless you pick a room.",
      )}
      {section(
        "Colour",
        <>
          {parts.colours}
          <label className="profile-check">
            <input
              type="checkbox"
              checked={draft.town_master}
              onChange={(event) =>
                update({ town_master: event.target.checked })
              }
            />
            Offer its agents the Town master role
          </label>
        </>,
        "Its tab, desk and card colour.",
      )}
      {section(
        "Look and sound",
        <div className="profile-diploma-look">
          <ProfileSprite
            look={draft.look}
            scale={4}
            animate
            label={`${draft.name} in Town`}
          />
          <div>{parts.look}</div>
        </div>,
      )}
      <section className="profile-diploma-seal" aria-label="Registrar's seal">
        {parts.launch}
      </section>
      {parts.foot}
      {removing ? (
        <div
          className="profile-diploma-actions profile-diploma-remove"
          role="alertdialog"
          aria-label={`Remove ${draft.name}?`}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              setRemoving(false);
            }
          }}
        >
          <span>
            Remove {draft.name}? Running agents keep running with what they were
            launched with.
          </span>
          <button ref={keep} type="button" onClick={() => setRemoving(false)}>
            Keep
          </button>
          <button
            type="button"
            className="profile-danger"
            onClick={() => {
              setRemoving(false);
              onRemove();
            }}
          >
            Remove
          </button>
        </div>
      ) : (
        <div className="profile-diploma-actions">
          <button
            type="button"
            className="profile-primary"
            disabled={saving}
            onClick={onGraduate}
          >
            <Play size={13} aria-hidden="true" /> Save and start
          </button>
          <button type="button" onClick={onDuplicate}>
            <Copy size={13} aria-hidden="true" /> Duplicate
          </button>
          <button type="button" onClick={() => setRemoving(true)}>
            <Trash2 size={13} aria-hidden="true" /> Remove
          </button>
        </div>
      )}
    </article>
  );
}
