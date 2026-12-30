import { useEffect, useId, useMemo, useState } from "react";
import {
  Blocks,
  Bot,
  Code2,
  ExternalLink,
  FolderOpen,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Server,
  Square,
  SquareTerminal,
} from "lucide-react";
import { worldLocalStorage } from "../../browserStorage";
import { AgentIcon } from "../../components/AgentIcon";
import { CloseButton } from "../../components/CloseButton";
import { useViewTheme } from "../../themeScope";
import type { WorldLeafObject, WorldObject } from "../worldObject";
import {
  type CodeProject,
  type CodeProjectFound,
  codeProjectFor,
  codeProjects,
  displayFolder,
} from "./codeProjects";
import {
  type CodeOpenRequest,
  onCodeOpenRequest,
  takeCodeOpen,
} from "./codeOpenRequest";
import {
  type IdeClient,
  type IdeInstance,
  type IdeProviderId,
  type IdeProviderStatus,
  type IdeRefusal,
  pageIdeClient,
} from "./ideClient";
import {
  ReloadedNote,
  useKeptWorkbenches,
  WorkbenchFrames,
  workbenchPage,
} from "./keptWorkbenches";
import { IdeProviderList } from "./IdeProviders";
import {
  IdeServerList,
  IdeStopDialog,
  ideProviderLabel,
  ideServerHost,
  ideSince,
  runningIdeServers,
} from "./IdeServers";
import { useIdeStatus } from "./useIdeStatus";
import {
  EndedWithRestart,
  FailureActions,
  InsecurePage,
  RESTARTED,
  Refusal,
} from "./codeFailures";
import { useBarClearOfDock } from "./codeBarDock";
import "./CodeView.css";

export { IdeIntegrationsSettings } from "./IdeIntegrationsSettings";

const PROJECT_KEY = "code.project";
const RAIL_KEY = "code.rail";
/** Below this width the rail starts collapsed, leaving VS Code the room. */
const RAIL_OPEN_MIN_WIDTH = 1100;

const STATUS_LABELS: Record<WorldLeafObject["status"], string> = {
  working: "Working",
  idle: "Idle",
  blocked: "Needs you",
  done: "Done",
  unknown: "Unknown",
};

function readProjectKey() {
  try {
    return worldLocalStorage.getItem(PROJECT_KEY);
  } catch {
    return null;
  }
}

function writeProjectKey(key: string) {
  try {
    worldLocalStorage.setItem(PROJECT_KEY, key);
  } catch {
    // Storage off: the choice lasts for this page.
  }
}

/** The owner's last choice, else open only on a wide window. */
function readRailOpen() {
  try {
    const saved = worldLocalStorage.getItem(RAIL_KEY);
    if (saved === "open") return true;
    if (saved === "closed") return false;
  } catch {
    // Storage off: fall back to the width.
  }
  return window.innerWidth >= RAIL_OPEN_MIN_WIDTH;
}

function writeRailOpen(open: boolean) {
  try {
    worldLocalStorage.setItem(RAIL_KEY, open ? "open" : "closed");
  } catch {
    // Storage off: the choice lasts for this page.
  }
}

/**
 * Enabled is enough: whether it is installed is checked on the project's
 * own host (World's computer or the SSH host) when it opens.
 */
const usable = (provider: IdeProviderStatus) => provider.enabled;

/** A refusal and the IDE it was for: another IDE chosen clears it. */
type ProjectRefusal = { provider: IdeProviderId; refusal: IdeRefusal };

/** A project (and file) waiting for its workbench to be ready. */
type Reveal = {
  key: string;
  path?: string;
  line?: number;
  /** Whether Code already asked to open the project for it. */
  opened: boolean;
};

const REFUSED: Record<
  Extract<CodeProjectFound, { refused: string }>["refused"],
  (label: string) => string
> = {
  gone: (label) => `Can't show ${label}: it is no longer where World saw it.`,
  stale: (label) =>
    `Can't show ${label}: its connection changed or went stale since. Open it again once it's connected.`,
  "no-folder": (label) =>
    `Can't open ${label}: no project on its host holds that folder.`,
};

/**
 * Code: the complete VS Code (or code-server / OpenVSCode Server) of the
 * host a project is on, World's own computer or an SSH host, filling the
 * view on World's own origin. A thin bar picks the project; the rail of
 * the project's agents and terminals folds away. World starts a server
 * only when asked, reuses it per project folder, and leaves editing, Git
 * and extensions to the IDE. Nothing here opens a desktop app.
 */
export default function CodeView({
  world,
  onOpenAgent,
  onOpenTerminal,
  client: clientProp,
  secure = window.isSecureContext,
}: {
  world: WorldObject;
  /** Opens an agent's Inspector at its chat history. */
  onOpenAgent: (id: string, view: "history") => unknown;
  onOpenTerminal: (id: string) => unknown;
  client?: IdeClient;
  /** Whether this page is HTTPS or localhost; tests try a plain-HTTP one. */
  secure?: boolean;
}) {
  const client = useMemo(() => clientProp ?? pageIdeClient(), [clientProp]);
  const ide = useIdeStatus(client);
  // VS Code's light/dark follows the frame's colour scheme (the server adds
  // auto-detect, workbench-theme.ts). Set on the frame itself: an inherited
  // change alone doesn't fire the frame's prefers-color-scheme change event.
  const theme = useViewTheme();
  const projects = useMemo(() => codeProjects(world), [world]);
  const [chosen, setChosen] = useState<string | null>(readProjectKey);
  const local = new Set(ide.status?.localConnections ?? []);
  const instances = ide.status?.instances ?? [];
  // The remembered project; else one with a running IDE; else the first
  // live one on this computer; else the first live one anywhere.
  const project =
    projects.find((entry) => entry.key === chosen) ??
    projects.find((entry) =>
      instances.some(
        (instance) =>
          instance.connectionId === entry.connectionId &&
          instance.folder === entry.folder,
      ),
    ) ??
    projects.find((entry) => !entry.stale && local.has(entry.connectionId)) ??
    projects.find((entry) => !entry.stale) ??
    null;
  // Known only when the service lists this computer's connections.
  const remote =
    project !== null && local.size > 0 && !local.has(project.connectionId);
  const [railOpen, setRailOpen] = useState(readRailOpen);
  const railId = useId();
  const [refusals, setRefusals] = useState<Record<string, ProjectRefusal>>({});
  const [opening, setOpening] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const [stopping, setStopping] = useState<IdeInstance | null>(null);
  const [serversOpen, setServersOpen] = useState(false);
  // The IDE list (Enable, Disable, Connect): the way back from any failure.
  const [idesOpen, setIdesOpen] = useState(false);
  const running = runningIdeServers(ide.status);
  const selectId = useId();
  // Zen's floating dock hangs over the top edge: the bar moves below it
  // when it would cover a control, as Town and Desk keep clear of it.
  const [barRef, dockClear] = useBarClearOfDock();
  // The restart note over a workbench World started again, until closed.
  const [restartSeen, setRestartSeen] = useState<string | null>(null);
  // Open in Code and the navigator (codeOpenRequest.ts): the request Code
  // took, the file waiting for its workbench, and what came of it.
  const [wanted, setWanted] = useState<CodeOpenRequest | null>(null);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [openNote, setOpenNote] = useState<string | null>(null);

  const providers = ide.status?.providers ?? [];
  const enabledProviders = providers.filter(usable);
  const [providerChoice, setProviderChoice] = useState<string | null>(null);
  const provider =
    enabledProviders.find((entry) => entry.id === providerChoice) ??
    enabledProviders[0] ??
    null;
  // One server per IDE and folder. An IDE the owner picked shows its own
  // server, or Open; else whichever one runs. Another IDE's failed server
  // never stands in front of the IDE that would open.
  const projectInstances = project
    ? instances.filter(
        (entry) =>
          entry.connectionId === project.connectionId &&
          entry.folder === project.folder,
      )
    : [];
  const picked = provider !== null && provider.id === providerChoice;
  const instance =
    projectInstances.find(
      (entry) => entry.state !== "failed" && entry.provider === provider?.id,
    ) ??
    (picked
      ? undefined
      : projectInstances.find((entry) => entry.state !== "failed")) ??
    projectInstances.find((entry) => entry.provider === provider?.id);
  const refused = project ? refusals[project.key] : undefined;
  const refusal =
    refused && refused.provider === provider?.id ? refused.refusal : undefined;
  // Where the project is, as plainly as World knows it.
  const computer = project ? computerName(project, local) : "";
  // Microsoft's VS Code can't connect from a plain-HTTP address: World
  // says so instead of a workbench that waits forever.
  const insecureFor = (id: string | undefined) =>
    secure
      ? undefined
      : providers.find((entry) => entry.id === id && entry.needsSecurePage);
  const insecure = insecureFor(instance?.provider ?? provider?.id);
  // A refusal answered to the last Open or Try again stands in front of the
  // failed server it was for, until an Open succeeds.
  const refusedOver = refusal && (!instance || instance.state === "failed");
  const restartNote =
    instance?.restarted &&
    restartSeen !== `${instance.id} ${instance.startedAt}`
      ? `${instance.id} ${instance.startedAt}`
      : null;

  const showingFrame = instance?.state === "ready" && !insecure;
  const kept = useKeptWorkbenches(instance, showingFrame, ide.status);

  const choose = (key: string) => {
    setChosen(key);
    writeProjectKey(key);
    setOpenError(null);
  };

  useEffect(() => {
    const take = () => {
      const request = takeCodeOpen();
      if (request) setWanted(request);
    };
    take();
    return onCodeOpenRequest(take);
  }, []);

  // A request shows its project, on its own connection and generation only.
  useEffect(() => {
    if (!wanted || !ide.status) return;
    setWanted(null);
    const found = codeProjectFor(projects, wanted);
    if ("refused" in found) {
      setReveal(null);
      setOpenNote(REFUSED[found.refused](wanted.label));
      return;
    }
    setOpenNote(null);
    choose(found.project.key);
    setReveal(
      wanted.path || wanted.open
        ? {
            key: found.project.key,
            ...(wanted.path ? { path: wanted.path } : {}),
            ...(wanted.line ? { line: wanted.line } : {}),
            opened: false,
          }
        : null,
    );
  }, [wanted, ide.status, projects]);

  // The file opens once its workbench is ready: in place when this page has
  // it loaded (its editors and unsaved edits stay), else after Code opens
  // the project. No IDE, or one this address can't run, leaves the panel
  // to explain.
  const revealProject = reveal && project?.key === reveal.key ? project : null;
  useEffect(() => {
    if (!reveal || !revealProject) return;
    if (!provider || insecure || revealProject.stale) {
      setReveal(null);
      return;
    }
    if (showingFrame && instance) {
      setReveal(null);
      if (!reveal.path) return;
      const pending = `Opening ${reveal.path.slice(reveal.path.lastIndexOf("/") + 1)}…`;
      setOpenNote(pending);
      client
        .reveal({
          instanceId: instance.id,
          connectionId: revealProject.connectionId,
          generation: revealProject.generation,
          page: workbenchPage(instance.id),
          path: reveal.path,
          ...(reveal.line ? { line: reveal.line } : {}),
        })
        .then(
          (result) =>
            setOpenNote((current) =>
              current === pending
                ? result.ok
                  ? null
                  : result.refusal.message
                : current,
            ),
          (cause: unknown) =>
            setOpenNote(cause instanceof Error ? cause.message : String(cause)),
        );
      return;
    }
    if (reveal.opened) {
      // Opening was refused or failed: the panel says why.
      if (!opening && (refusedOver || instance?.state === "failed"))
        setReveal(null);
      return;
    }
    if (opening || instance?.state === "starting") return;
    setReveal({ ...reveal, opened: true });
    void open(revealProject);
  }, [
    reveal,
    revealProject,
    provider,
    insecure,
    showingFrame,
    instance,
    opening,
    refusedOver,
  ]);

  const open = async (target: CodeProject, using = provider) => {
    if (!using) return;
    setOpening(target.key);
    setOpenError(null);
    try {
      const result = await client.open({
        provider: using.id,
        connectionId: target.connectionId,
        generation: target.generation,
        folder: target.folder,
      });
      if (result.ok) {
        setRefusals((current) => {
          const rest = { ...current };
          delete rest[target.key];
          return rest;
        });
      } else
        setRefusals((current) => ({
          ...current,
          [target.key]: { provider: using.id, refusal: result.refusal },
        }));
      await ide.reload();
    } catch (cause) {
      setOpenError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setOpening(null);
    }
  };

  /**
   * Try again where nothing was opened (the secure-address screen): read
   * the IDEs again, so a change made elsewhere (another IDE enabled in
   * Settings, World opened over HTTPS in a new tab) shows here.
   */
  const checkAgain = async () => {
    setChecking(true);
    try {
      await ide.reload(true);
    } finally {
      setChecking(false);
    }
  };

  /** Opens the IDE list over the view; the failure stays beneath it. */
  const chooseIde = () => {
    setServersOpen(false);
    setIdesOpen(true);
  };

  const stop = async (target: IdeInstance) => {
    try {
      // The frame goes only once the status shows its server gone or
      // failed: a failed stop leaves it running, its workbench loaded.
      ide.apply(await client.stop(target.id));
    } catch (cause) {
      setOpenError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  // The host as the project picker names it, else its SSH destination.
  const hostLabel = (entry: IdeInstance) =>
    projects.find((candidate) => candidate.connectionId === entry.connectionId)
      ?.hostLabel ?? ideServerHost(entry);
  const projectOf = (entry: IdeInstance) =>
    projects.find(
      (candidate) =>
        candidate.connectionId === entry.connectionId &&
        candidate.folder === entry.folder,
    );

  const keptFrames = instances.filter(
    (entry) =>
      entry.state !== "failed" &&
      kept.visited.includes(entry.id) &&
      !insecureFor(entry.provider),
  );

  return (
    <div
      className="code-view"
      data-state={stageState()}
      data-rail={project && railOpen ? "open" : "closed"}
    >
      <header
        ref={barRef}
        className="code-view-bar"
        data-dock={dockClear ? "below" : undefined}
        style={dockClear ? { paddingTop: dockClear + 2 } : undefined}
      >
        <Code2 size={16} aria-hidden className="code-view-mark" />
        {projects.length ? (
          <label
            className="code-view-project"
            htmlFor={selectId}
            data-help="code.project"
          >
            <span className="world-sr-only">Project</span>
            <select
              id={selectId}
              value={project?.key ?? ""}
              onChange={(event) => {
                setReveal(null);
                setOpenNote(null);
                choose(event.target.value);
              }}
            >
              {groupByHost(projects).map(([host, entries]) => (
                <optgroup key={host} label={host}>
                  {entries.map((entry) => (
                    <option key={entry.key} value={entry.key}>
                      {entry.label}
                      {entry.stale ? " (stale)" : ""}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        ) : null}
        {project ? (
          <span className="code-view-where" title={project.folder}>
            <FolderOpen size={13} aria-hidden />
            {project.hostLabel} · {displayFolder(project.folder)}
          </span>
        ) : null}
        <span className="code-view-bar-spacer" />
        {enabledProviders.length > 1 ? (
          <label className="code-view-provider">
            <span className="world-sr-only">IDE</span>
            <select
              value={provider?.id ?? ""}
              onChange={(event) => setProviderChoice(event.target.value)}
            >
              {enabledProviders.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
        ) : provider ? (
          <span className="code-view-provider-label">{provider.label}</span>
        ) : null}
        {showingFrame ? (
          <a
            className="code-view-bar-action"
            href={instance.url}
            target="_blank"
            rel="noopener"
            title="Open this VS Code in its own browser tab"
          >
            <ExternalLink size={14} aria-hidden />
            <span>New tab</span>
          </a>
        ) : null}
        {instance && instance.state !== "failed" ? (
          <button
            type="button"
            className="code-view-bar-action"
            disabled={instance.stopping}
            onClick={() => setStopping(instance)}
          >
            <Square size={13} aria-hidden />
            <span>Stop</span>
          </button>
        ) : null}
        {ide.status ? (
          <button
            type="button"
            className="code-view-bar-action"
            aria-expanded={idesOpen}
            title="Enable, disable or connect an IDE"
            onClick={() => {
              setServersOpen(false);
              setIdesOpen(!idesOpen);
            }}
          >
            <Blocks size={13} aria-hidden />
            <span>IDEs</span>
          </button>
        ) : null}
        {running.length ? (
          <button
            type="button"
            className="code-view-bar-action"
            aria-expanded={serversOpen}
            title="IDE servers World started that still run"
            onClick={() => {
              setIdesOpen(false);
              setServersOpen(!serversOpen);
            }}
          >
            <Server size={13} aria-hidden />
            <span>Servers</span>
            <span className="code-view-rail-count">{running.length}</span>
          </button>
        ) : null}
        {project ? (
          <button
            type="button"
            className="code-view-bar-action code-view-rail-toggle"
            aria-label="Agents and terminals"
            aria-expanded={railOpen}
            aria-controls={railId}
            title={
              railOpen
                ? "Hide the project's agents and terminals"
                : "Show the project's agents and terminals"
            }
            onClick={() => {
              setRailOpen(!railOpen);
              writeRailOpen(!railOpen);
            }}
          >
            {railOpen ? (
              <PanelRightClose size={14} aria-hidden />
            ) : (
              <PanelRightOpen size={14} aria-hidden />
            )}
            {!railOpen && project.leaves.length ? (
              <span className="code-view-rail-count">
                {project.leaves.length}
              </span>
            ) : null}
          </button>
        ) : null}
      </header>
      <div className="code-view-body">
        {serversOpen && ide.status && running.length ? (
          <section className="code-view-servers" aria-label="IDE servers">
            <div className="code-view-servers-head">
              <h2>Running IDE servers</h2>
              <CloseButton onClick={() => setServersOpen(false)} />
            </div>
            <p className="code-view-muted">
              They keep running when you leave Code, close the browser or World
              restarts, until you stop them.
            </p>
            <IdeServerList
              status={ide.status}
              hostLabel={hostLabel}
              onStop={stop}
              onForget={async (entry) =>
                ide.apply(await client.forget(entry.id))
              }
              onShow={(entry) => {
                // Show this server: its project and its IDE, so a picked
                // IDE without a server doesn't stand in front of it.
                const target = projectOf(entry);
                if (target) choose(target.key);
                setProviderChoice(entry.provider);
                setServersOpen(false);
              }}
            />
          </section>
        ) : null}
        {idesOpen && ide.status ? (
          <section
            className="code-view-servers code-view-ides"
            aria-label="IDEs"
          >
            <div className="code-view-servers-head">
              <h2>IDEs</h2>
              <CloseButton onClick={() => setIdesOpen(false)} />
            </div>
            <p className="code-view-muted">
              Enable the one to open projects with. World never installs one:
              each opens only on a computer where it is installed.
            </p>
            <IdeProviderList
              status={ide.status}
              client={client}
              onStatus={ide.apply}
              onEnabled={(id) => setProviderChoice(id)}
            />
          </section>
        ) : null}
        <section className="code-view-stage" aria-label="IDE">
          <WorkbenchFrames
            frames={keptFrames}
            front={showingFrame ? instance.id : null}
            title={(entry) =>
              `${providerLabel(entry)} — ${displayFolder(entry.folder)}`
            }
            theme={theme}
          />
          {openNote ? (
            <p className="code-view-reloaded code-view-open-note" role="status">
              <span>{openNote}</span>
              <CloseButton onClick={() => setOpenNote(null)} />
            </p>
          ) : showingFrame && restartNote ? (
            <p className="code-view-reloaded" role="status">
              <span>{RESTARTED}</span>
              <CloseButton onClick={() => setRestartSeen(restartNote)} />
            </p>
          ) : kept.reloaded && instance ? (
            <ReloadedNote
              why={kept.reloaded}
              ide={providerLabel(instance)}
              onClose={kept.dismiss}
            />
          ) : null}
          {showingFrame ? null : (
            <div className="code-view-panel">{panel()}</div>
          )}
        </section>
        {project && railOpen ? (
          <ProjectContext
            id={railId}
            project={project}
            onOpenAgent={(id) => onOpenAgent(id, "history")}
            onOpenTerminal={onOpenTerminal}
          />
        ) : null}
      </div>
      <IdeStopDialog
        instance={stopping}
        providers={providers}
        hostLabel={hostLabel}
        onClose={() => setStopping(null)}
        onStop={stop}
      />
    </div>
  );

  function providerLabel(entry: IdeInstance) {
    return ideProviderLabel(providers, entry);
  }

  function stageState() {
    if (!ide.status) return "loading";
    if (!project) return "no-project";
    if (!provider) return "integration";
    if (insecure) return "insecure-page";
    if (refusedOver) return "refused";
    if (instance) return instance.state;
    return "closed";
  }

  function panel() {
    if (ide.error && !ide.status)
      return (
        <p className="code-view-error" role="alert">
          {ide.error}
        </p>
      );
    if (!ide.status)
      return (
        <p className="code-view-muted">
          <Loader2 size={16} className="code-view-spin" aria-hidden /> Looking
          for installed IDEs…
        </p>
      );
    if (!provider)
      return (
        <div className="code-view-integration">
          <h2>Your own VS Code, inside World</h2>
          <p>
            Code opens the VS Code installed on the computer a project is on,
            this one or an SSH host, with your extensions, settings and profile,
            right here in World. The project's agents and terminals stay one
            click away. Enable one to start.
          </p>
          {openError ? (
            <p className="code-view-error" role="alert">
              {openError}
            </p>
          ) : null}
          <IdeProviderList
            status={ide.status}
            client={client}
            onStatus={ide.apply}
            onEnabled={(id) => setProviderChoice(id)}
          />
        </div>
      );
    if (!project)
      return (
        <div className="code-view-empty">
          <h2>No projects yet</h2>
          <p>
            A project is the folder of a room or an agent. Start an agent or
            open a room, and its folder shows here.
          </p>
        </div>
      );
    if (insecure)
      return (
        <InsecurePage
          label={insecure.label}
          computer={computer}
          busy={checking}
          onRetry={() => void checkAgain()}
          onChoose={chooseIde}
        />
      );
    if (instance?.state === "starting")
      return (
        <div className="code-view-starting" role="status">
          <Loader2 size={22} className="code-view-spin" aria-hidden />
          <h2>
            {instance.downloading
              ? `${provider.label} is getting its server ready`
              : `Starting ${provider.label}`}
          </h2>
          <p>
            {instance.downloading
              ? `The first start on ${project.hostLabel} downloads VS Code's web server, about a minute. Later starts are quick.`
              : `For ${displayFolder(project.folder)} on ${project.hostLabel}${instance.sshDestination ? ", over SSH" : ""}.`}
          </p>
          {instance.restarted ? (
            <p className="code-view-muted">{RESTARTED}</p>
          ) : null}
        </div>
      );
    if (instance?.state === "detached") {
      const since = ideSince(instance.startedAt);
      const using =
        providers.find((entry) => entry.id === instance.provider) ?? provider;
      return (
        <div className="code-view-detached">
          <h2>
            {providerLabel(instance)} still runs on {hostLabel(instance)}
          </h2>
          <p>
            {since ? `Running since ${since}. ` : ""}World isn't attached to it
            right now; whatever runs in it keeps running.
          </p>
          {instance.reason ? (
            <p className="code-view-muted">{instance.reason}</p>
          ) : null}
          {kept.visited.includes(instance.id) ? (
            <p className="code-view-muted">
              Its open editors and unsaved changes stay as they are: VS Code
              reconnects when World attaches again.
            </p>
          ) : null}
          {project.stale ? (
            <p role="alert">
              This project's connection is stale. Reconnect it to open the IDE
              again.
            </p>
          ) : null}
          <div className="code-view-detached-actions">
            <button
              type="button"
              className="primary"
              disabled={opening !== null || project.stale || instance.stopping}
              onClick={() => void open(project, using)}
            >
              {opening === project.key ? (
                <Loader2 size={14} className="code-view-spin" aria-hidden />
              ) : (
                <Code2 size={14} aria-hidden />
              )}
              Open
            </button>
            <button
              type="button"
              disabled={instance.stopping}
              onClick={() => setStopping(instance)}
            >
              <Square size={13} aria-hidden /> Stop…
            </button>
          </div>
          {openError ? (
            <p className="code-view-error" role="alert">
              {openError}
            </p>
          ) : null}
        </div>
      );
    }
    if (refusedOver)
      return (
        <Refusal
          refusal={refusal}
          project={project}
          computer={computer}
          ideLabel={provider.label}
          busy={opening !== null}
          working={opening === project.key}
          onRetry={() => void open(project)}
          onShowServers={() => setServersOpen(true)}
          onChoose={chooseIde}
        />
      );
    if (instance?.state === "failed" && instance.ended === "restart")
      // Nothing failed: the host restarted. Open starts it again.
      return (
        <EndedWithRestart
          label={providerLabel(instance)}
          computer={computer}
          busy={opening !== null || project.stale}
          working={opening === project.key}
          error={openError}
          onOpen={() => void open(project)}
          onChoose={chooseIde}
        />
      );
    if (instance?.state === "failed")
      return (
        <div className="code-view-failed">
          <h2>
            {providerLabel(instance)} stopped on {computer}
          </h2>
          <p role="alert">{instance.reason ?? "The server exited."}</p>
          <FailureActions
            busy={opening !== null || project.stale}
            working={opening === project.key}
            onRetry={() => void open(project)}
            onChoose={chooseIde}
          />
          {openError ? (
            <p className="code-view-error" role="alert">
              {openError}
            </p>
          ) : null}
        </div>
      );
    return (
      <div className="code-view-closed">
        <h2>{project.label}</h2>
        <p className="code-view-muted">
          {project.hostLabel} · {displayFolder(project.folder)}
        </p>
        {remote && !project.stale ? (
          <p className="code-view-muted">
            On {project.hostLabel}, over SSH: World starts {provider.label}{" "}
            there and shows it here.
          </p>
        ) : null}
        {project.stale ? (
          <p role="alert">
            This project's connection is stale. Reconnect it to open the
            project.
          </p>
        ) : null}
        <button
          type="button"
          className="primary"
          disabled={opening !== null || project.stale}
          onClick={() => void open(project)}
        >
          {opening === project.key ? (
            <Loader2 size={14} className="code-view-spin" aria-hidden />
          ) : (
            <Code2 size={14} aria-hidden />
          )}
          Open in {provider.label}
        </button>
        {!secure ? (
          <p className="code-view-note">
            This address isn't secure, so VS Code's webviews, previews and
            clipboard may not work. Open World over HTTPS or at localhost on
            this computer.
          </p>
        ) : null}
        {openError ? (
          <>
            <p className="code-view-error" role="alert">
              World couldn't open {provider.label} on {computer}: {openError}
            </p>
            <FailureActions onChoose={chooseIde} />
          </>
        ) : null}
      </div>
    );
  }
}

/** Named so a phone user knows which computer: World's own, or the host's. */
function computerName(project: CodeProject, local: Set<string>) {
  if (!local.has(project.connectionId)) return project.hostLabel;
  return /^(local|this computer)$/i.test(project.hostLabel)
    ? "the computer World runs on"
    : `${project.hostLabel}, the computer World runs on`;
}

function groupByHost(projects: CodeProject[]) {
  const groups = new Map<string, CodeProject[]>();
  for (const project of projects) {
    const list = groups.get(project.hostLabel) ?? [];
    list.push(project);
    groups.set(project.hostLabel, list);
  }
  return [...groups.entries()];
}

function ProjectContext({
  id,
  project,
  onOpenAgent,
  onOpenTerminal,
}: {
  id: string;
  project: CodeProject;
  onOpenAgent: (id: string) => unknown;
  onOpenTerminal: (id: string) => unknown;
}) {
  const agents = project.leaves.filter((leaf) => leaf.kind === "agent");
  const terminals = project.leaves.filter((leaf) => leaf.kind !== "agent");
  return (
    <aside
      id={id}
      className="code-view-context"
      aria-label="Project agents and terminals"
    >
      <ContextGroup
        title="Agents"
        empty="No agents in this project."
        leaves={agents}
        onOpen={onOpenAgent}
      />
      <ContextGroup
        title="Terminals"
        empty="No terminals."
        leaves={terminals}
        onOpen={onOpenTerminal}
      />
      {project.spaces.length ? (
        <p className="code-view-context-rooms">
          {project.spaces.length === 1 ? "Room" : "Rooms"}:{" "}
          {project.spaces.map((space) => space.label).join(", ")}
        </p>
      ) : null}
    </aside>
  );
}

function ContextGroup({
  title,
  empty,
  leaves,
  onOpen,
}: {
  title: string;
  empty: string;
  leaves: WorldLeafObject[];
  onOpen: (id: string) => unknown;
}) {
  return (
    <section className="code-view-context-group">
      <h3>
        {title}
        {leaves.length ? <span>{leaves.length}</span> : null}
      </h3>
      {leaves.length ? (
        <ul>
          {leaves.map((leaf) => {
            const live = !leaf.stale;
            return (
              <li key={leaf.id}>
                <button
                  type="button"
                  className="code-view-leaf"
                  data-status={leaf.status}
                  disabled={!live}
                  title={live ? `Open ${leaf.name}` : `${leaf.name} is stale`}
                  onClick={() => {
                    // Opening reports its own failures in the Inspector.
                    void Promise.resolve(onOpen(leaf.id)).catch(
                      () => undefined,
                    );
                  }}
                >
                  {leaf.kind === "agent" ? (
                    leaf.pane.agent ? (
                      <AgentIcon agent={leaf.pane.agent} compact />
                    ) : (
                      <Bot size={14} aria-hidden />
                    )
                  ) : (
                    <SquareTerminal size={14} aria-hidden />
                  )}
                  <span className="code-view-leaf-name">{leaf.name}</span>
                  {leaf.kind === "agent" ? (
                    <span className="code-view-leaf-status">
                      {STATUS_LABELS[leaf.status]}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="code-view-muted">{empty}</p>
      )}
    </section>
  );
}
