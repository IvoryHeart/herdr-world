import { ExternalLink, Monitor } from "lucide-react";
import { type FormEvent, useEffect, useId, useState } from "react";
import { CloseButton } from "../../components/CloseButton";
import type { CodeProject } from "./codeProjects";
import "./DesktopEditor.css";
import type { DesktopRequest } from "./useCodeOpen";
import {
  DESKTOP_ALIAS_LIMIT,
  DESKTOP_EDITORS,
  type DesktopTarget,
  desktopEditorHref,
  desktopEditorPrefs,
  desktopRoute,
  forgetDesktopAlias,
  setDesktopAlias,
  setPreferDesktop,
  useDesktopEditorPrefs,
} from "./desktopEditorLinks";

// The last Open in Code opened at once: each opens once, also when the
// panel showing it is drawn again.
let lastLaunched = 0;

/** Opens an editor link in this page's browser, so on this device. */
export function openDesktopLink(href: string) {
  window.location.assign(href);
}

function targetName(target: DesktopTarget) {
  const name = target.path.slice(target.path.lastIndexOf("/") + 1) || "/";
  return target.line ? `${name}:${target.line}` : name;
}

/**
 * Open in desktop VS Code (#2001): the file (or the project folder) in the
 * desktop editor of the device this page is on. Shown where the browser
 * editor can't run, and over Code when this device opens files there first.
 * It offers the file Open in Code asked for in the project, else the
 * project's folder. An Open in Code sent while this device opens files
 * there first (`asked.auto`) opens it at once, once the link is known.
 */
export function DesktopEditorOpen({
  project,
  asked: request,
  computer,
  localConnections,
  pageOnWorldComputer,
  launch,
  onClose,
}: {
  project: Pick<
    CodeProject,
    "key" | "connectionId" | "generation" | "folder" | "stale"
  >;
  /** The latest Open in Code sent to the desktop editor, for any project. */
  asked: DesktopRequest | null;
  /** The computer the files are on, as Code names it. */
  computer: string;
  localConnections: ReadonlySet<string>;
  pageOnWorldComputer: boolean;
  launch: (href: string) => void;
  onClose?: (() => void) | undefined;
}) {
  // A stale project, or a request sent under another generation, offers
  // nothing to open: cached evidence is never actionable.
  const live = !project.stale;
  const asked =
    live &&
    request?.key === project.key &&
    request.generation === project.generation
      ? request
      : null;
  const target: DesktopTarget = {
    path: asked?.path ?? project.folder,
    ...(asked?.line ? { line: asked.line } : {}),
  };
  const { connectionId } = project;
  const prefs = useDesktopEditorPrefs();
  const editor = DESKTOP_EDITORS[prefs.editor];
  const route = desktopRoute(connectionId, {
    localConnections,
    pageOnWorldComputer,
    aliases: prefs.aliases,
  });
  const href = live ? desktopEditorHref(prefs.editor, target, route) : null;
  const [editing, setEditing] = useState(false);
  const [opened, setOpened] = useState(false);
  const titleId = useId();

  useEffect(() => {
    if (!asked?.auto || !href || asked.request <= lastLaunched) return;
    lastLaunched = asked.request;
    launch(href);
    setOpened(true);
  }, [asked?.request, href]);

  const needsAlias = live && (route.kind === "alias-needed" || editing);
  return (
    <section className="code-view-desktop" aria-labelledby={titleId}>
      <div className="code-view-desktop-head">
        <h3 id={titleId}>
          <Monitor size={14} aria-hidden /> Open in desktop {editor.label}
        </h3>
        {onClose ? <CloseButton onClick={onClose} /> : null}
      </div>
      <p className="code-view-muted">
        <code>{targetName(target)}</code> on {computer}, in the {editor.label}{" "}
        installed on the device you're using.
      </p>
      {!live ? (
        <p className="code-view-muted" role="status">
          This project's connection is stale. Reconnect it to open it in desktop{" "}
          {editor.label}.
        </p>
      ) : needsAlias ? (
        <AliasForm
          hostKey={route.hostKey}
          computer={computer}
          current={route.kind === "ssh" ? route.alias : ""}
          onDone={() => setEditing(false)}
          onCancel={editing ? () => setEditing(false) : undefined}
        />
      ) : href ? (
        <a
          className="code-view-desktop-open"
          href={href}
          onClick={() => setOpened(true)}
        >
          <ExternalLink size={14} aria-hidden /> Open in desktop {editor.label}
        </a>
      ) : null}
      {live && route.kind === "ssh" && !editing ? (
        <p className="code-view-muted">
          Over SSH as <code>{route.alias}</code> from this device.{" "}
          <button
            type="button"
            className="code-view-link"
            onClick={() => setEditing(true)}
          >
            Change
          </button>
        </p>
      ) : null}
      {live && opened && !needsAlias ? (
        <p className="code-view-muted" role="status">
          Asked this device to open it in {editor.label}. Nothing opened? Check
          that {editor.label}
          {route.kind === "ssh" ? " and its Remote - SSH extension are" : " is"}{" "}
          installed here.
        </p>
      ) : null}
      <PreferDesktop label={editor.label} />
    </section>
  );
}

function PreferDesktop({ label }: { label: string }) {
  const prefs = useDesktopEditorPrefs();
  return (
    <label className="code-view-desktop-default">
      <input
        type="checkbox"
        checked={prefs.preferDesktop}
        onChange={(event) => setPreferDesktop(event.target.checked)}
      />
      Open in Code opens files in desktop {label} on this device
    </label>
  );
}

function AliasForm({
  hostKey,
  computer,
  current,
  onDone,
  onCancel,
}: {
  hostKey: string;
  computer: string;
  current: string;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const [value, setValue] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const alias = value.trim();
    if (setDesktopAlias(hostKey, alias, computer)) {
      setError(null);
      onDone();
      return;
    }
    const kept = Object.keys(desktopEditorPrefs().aliases);
    setError(
      kept.length >= DESKTOP_ALIAS_LIMIT && !kept.includes(hostKey)
        ? `This device keeps ${DESKTOP_ALIAS_LIMIT} SSH aliases. Remove one in Settings → Integrations first.`
        : "Use an OpenSSH alias or user@host, without a port, path or options.",
    );
  };
  return (
    <form className="code-view-desktop-alias" onSubmit={submit}>
      <label htmlFor={inputId}>SSH alias for {computer} on this device</label>
      <p className="code-view-muted">
        The OpenSSH alias (or user@host) this device's VS Code reaches it by, as
        in this device's SSH config. World keeps it in this browser only, never
        a key or password.
      </p>
      <div className="code-view-desktop-alias-row">
        <input
          id={inputId}
          value={value}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          placeholder="devbox"
          aria-invalid={error ? true : undefined}
          onChange={(event) => setValue(event.target.value)}
        />
        <button type="submit" className="primary" disabled={!value.trim()}>
          Save
        </button>
        {onCancel ? (
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        ) : null}
      </div>
      {error ? (
        <p className="code-view-error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}

/**
 * Settings → Integrations: this device's desktop editor, whether Open in
 * Code goes there first, and the SSH aliases it keeps, each with Remove.
 */
export function DesktopEditorSettings() {
  const prefs = useDesktopEditorPrefs();
  const editor = DESKTOP_EDITORS[prefs.editor];
  const aliases = Object.entries(prefs.aliases);
  return (
    <div className="code-desktop-settings">
      <div className="agent-integrations-heading">
        <strong>Desktop {editor.label} on this device</strong>
        <span>
          Open in Code can open files in the {editor.label} of the device you're
          using
        </span>
      </div>
      <PreferDesktop label={editor.label} />
      {aliases.length ? (
        <ul className="code-desktop-aliases" aria-label="SSH aliases">
          {aliases.map(([key, entry]) => (
            <li key={key}>
              <span>
                {entry.label}: <code>{entry.alias}</code>
              </span>
              <button
                type="button"
                aria-label={`Remove the SSH alias for ${entry.label}`}
                onClick={() => forgetDesktopAlias(key)}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">
          No SSH aliases yet. Code asks for one the first time a file on another
          computer opens in desktop {editor.label}.
        </p>
      )}
    </div>
  );
}
