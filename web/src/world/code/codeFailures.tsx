import { Blocks, Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import type { CodeProject } from "./codeProjects";
import type { IdeRefusal } from "./ideClient";

/** What World says when an Open found the server stopped and started it. */
export const RESTARTED = "The IDE server had stopped; World started it again.";

/**
 * The way on from a failure: the same again, and back to the IDE list to
 * choose another IDE or option. Try again is left out only where the screen
 * already has it (Open).
 */
export function FailureActions({
  retry = "Try again",
  busy = false,
  working = false,
  onRetry,
  onChoose,
}: {
  retry?: string;
  busy?: boolean;
  /** Its own retry runs: it says so while World checks and starts. */
  working?: boolean;
  onRetry?: () => void;
  onChoose?: () => void;
}) {
  return (
    <div className="code-view-detached-actions">
      {onRetry ? (
        <button
          type="button"
          className="primary"
          disabled={busy || working}
          aria-busy={working || undefined}
          onClick={onRetry}
        >
          {working ? (
            <Loader2 size={14} className="code-view-spin" aria-hidden />
          ) : null}
          {retry}
        </button>
      ) : null}
      {onChoose ? (
        <button type="button" onClick={onChoose}>
          <Blocks size={13} aria-hidden /> Choose another IDE
        </button>
      ) : null}
    </div>
  );
}

export function InsecurePage({
  label,
  computer,
  busy,
  onRetry,
  onChoose,
  children,
}: {
  label: string;
  computer: string;
  busy: boolean;
  /** Open in desktop VS Code for the same file (DesktopEditor.tsx). */
  children?: ReactNode;
  /** Checks again: this address stays plain HTTP until World is opened on HTTPS. */
  onRetry: () => void;
  onChoose: () => void;
}) {
  return (
    <div className="code-view-refusal" data-code="insecure-page">
      <h2>{label} needs a secure address</h2>
      <p role="alert">
        It can run on {computer}, but this browser can't show it here.
        Microsoft's VS Code connects only from a page served over HTTPS, or at
        localhost on the computer World runs on. This page is plain HTTP at{" "}
        {window.location.host}, so it would never finish opening.
      </p>
      <p>
        Open World over HTTPS instead: give World a certificate, or put it
        behind an HTTPS proxy such as <code>tailscale serve</code>. On the
        computer World runs on, localhost works too. code-server and OpenVSCode
        Server work on this address: choose one of them instead.
      </p>
      <FailureActions busy={busy} onRetry={onRetry} onChoose={onChoose} />
      {children}
    </div>
  );
}

export function Refusal({
  refusal,
  project,
  computer,
  ideLabel,
  busy,
  working,
  onRetry,
  onShowServers,
  onChoose,
}: {
  refusal: IdeRefusal;
  project: CodeProject;
  /** The project's computer, as plainly as World knows it. */
  computer: string;
  /** The IDE refused. */
  ideLabel: string;
  busy: boolean;
  /** Its Try again runs. */
  working: boolean;
  onRetry: () => void;
  /** The cap: World stops none to make room; show the running ones. */
  onShowServers: () => void;
  /** Opens the IDE list. */
  onChoose: () => void;
}) {
  return (
    <div className="code-view-refusal" data-code={refusal.code}>
      <h2>
        {refusal.code === "limit"
          ? "Too many IDEs are running"
          : refusal.code === "missing"
            ? `${ideLabel} isn't installed on ${computer}`
            : `World can't open ${project.label} in ${ideLabel} on ${computer}`}
      </h2>
      <p role="alert">{refusal.message}</p>
      {refusal.code === "missing" ? (
        <p className="code-view-muted">
          World never installs an IDE. Install it on {project.hostLabel} and try
          again, or choose another IDE.
        </p>
      ) : null}
      {refusal.code === "folder" ? (
        <p className="code-view-muted">Check that its drive is mounted.</p>
      ) : null}
      {refusal.code === "limit" ? (
        <button type="button" onClick={onShowServers}>
          Show running servers
        </button>
      ) : null}
      <FailureActions
        busy={busy}
        working={working}
        onRetry={onRetry}
        onChoose={onChoose}
      />
    </div>
  );
}

/**
 * A server that ended because its computer restarted: nothing broke, so it
 * says so and offers Open again. World starts nothing on its own.
 */
export function EndedWithRestart({
  label,
  computer,
  busy,
  working,
  error,
  onOpen,
  onChoose,
}: {
  label: string;
  computer: string;
  busy: boolean;
  working: boolean;
  error: string | null;
  onOpen: () => void;
  onChoose: () => void;
}) {
  return (
    <div className="code-view-failed" data-ended="restart">
      <h2>
        {label} ended when {computer} restarted
      </h2>
      <p>
        Your files are unchanged; extensions, terminals and tasks that ran in it
        ended.
      </p>
      <FailureActions
        retry="Open again"
        busy={busy}
        working={working}
        onRetry={onOpen}
        onChoose={onChoose}
      />
      {error ? (
        <p className="code-view-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
