import { useEffect, useRef } from "react";
import { bridge } from "../api";
import {
  listenForTaskNotificationActivation,
  TASK_NOTIFICATION_ACTIVATE_EVENT,
} from "../taskNotifications";
import type { InspectorView } from "../workspaceResource";
import {
  isWorldOpenNotification,
  isWorldOpenTarget,
  type WorldOpenShow,
  type WorldOpenTarget,
} from "../../../shared/worldOpen";
import { PLACE_SETTINGS } from "../../../shared/placeSettings";
import { DOCUMENT_REFUSED, documentPlace } from "../../../shared/worldDocument";
import type { MemoryLibraryRequest } from "./memory/memoryEvents";
import { worldIntentViews } from "./worldInspectorSelection";
import type { WorldObject, WorldObjectNode } from "./worldObject";
import { listenForWorldOpenRequests } from "./worldOpenRequest";
import { requestCodeOpen } from "./code/codeOpenRequest";
import type { WorldView } from "./worldViewRouting";

/**
 * `herdr-world open` (#1383) in this page: the service sends a resolved
 * target (shared/worldOpen.ts), or the owner opens its link. Each view shows
 * it in its own form, through the same paths World's search and Needs you
 * use, so opening an element lands where choosing it in search does.
 */
export type WorldOpenDeps = {
  view: WorldView;
  world: Pick<WorldObject, "leaves" | "spaces">;
  setView(view: WorldView): void;
  /** Open a found node exactly as choosing it in World's search does. */
  openFound(node: WorldObjectNode, opens?: InspectorView): Promise<boolean>;
  openQuestion(askId: string): void;
  /** Settings, at an entry or category. */
  openSettings(id: string): void;
  /** Closes Settings if it is open, so the target shows in front. */
  closeSettings(): void;
  /** False when the Library has nothing to show for the request. */
  openLibrary(request: MemoryLibraryRequest): boolean;
  /**
   * Whether the Library knows yet if it can show the request: a host whose
   * agents have stopped shows only what they made, known once its first
   * shelf read is done (libraryDecided).
   */
  libraryReady(request: MemoryLibraryRequest): boolean;
  /** Calls back whenever what the Library knows may have changed. */
  onLibraryChange(listener: () => void): () => void;
  /** Open a document's window (#1975), already checked against World. */
  openDocument(target: PlacedWorldDocument): void;
  notify(kind: "info" | "error", message: string, detail: string): void;
};

/** @internal Exported for its unit tests. */
export type WorldDocumentTarget = Extract<WorldOpenTarget, { kind: "doc" }>;
/** A document target placed in this page's World, with the folder allowing it. */
export type PlacedWorldDocument = WorldDocumentTarget & { folder: string };

/**
 * A document target checked against this page's World: its host's current
 * generation and a room there whose folder, or an agent's working folder,
 * holds it (shared/worldDocument.ts). A link made by hand, or for a folder
 * no room or agent works in any more, is refused here as on the service.
 * The window then reads it relative to that folder, and the host read
 * refuses a real path (symlinks followed) outside it.
 * @internal Exported for its unit tests.
 */
export function placeWorldDocument(
  target: WorldDocumentTarget,
  world: Pick<WorldObject, "leaves" | "spaces">,
): PlacedWorldDocument | string {
  const host = <T extends { connectionId: string; stale: boolean }>(
    nodes: readonly T[],
  ) =>
    nodes.filter(
      (node) => node.connectionId === target.connection_id && !node.stale,
    );
  const spaces = host(world.spaces);
  const leaves = host(world.leaves);
  const generation = (spaces[0] ?? leaves[0])?.generation;
  if (generation === undefined)
    return "Its host is offline or no longer in World.";
  const place = documentPlace(
    target.path,
    spaces.map((space) => space.workspace),
    leaves.map((leaf) => leaf.pane),
    target.workspace_id,
  );
  if (!place) return `${DOCUMENT_REFUSED}.`;
  return {
    ...target,
    generation,
    workspace_id: place.workspace_id,
    path: place.path,
    folder: place.folder,
  };
}

const WINDOW_VIEW: Record<WorldOpenShow, InspectorView> = {
  chat: "history",
  terminal: "terminal",
  files: "files",
};
const SHOW_WORD: Record<WorldOpenShow, string> = {
  chat: "Chat",
  terminal: "Terminal",
  files: "Files",
};

/** The Library request a `library` target opens. */
function libraryRequestOf(
  target: Extract<WorldOpenTarget, { kind: "library" }>,
): MemoryLibraryRequest {
  return {
    connectionId: target.connection_id,
    wing: target.wing,
    ...(target.wing === "memory"
      ? { entryId: target.entry_id }
      : { artefactId: target.entry_id }),
  };
}

/**
 * Show one resolved target; what this view cannot show, it says.
 * @internal Exported for its unit tests; pages use useWorldOpen.
 */
export async function openWorldTarget(
  target: WorldOpenTarget,
  deps: WorldOpenDeps,
): Promise<boolean> {
  const cannot = (detail: string) => {
    deps.notify("error", `Can't open ${target.label}`, detail);
    return false;
  };
  // Settings covers the page: anything else opens in front of it, not behind.
  if (target.kind !== "settings") deps.closeSettings();
  switch (target.kind) {
    case "view":
      deps.setView(target.view);
      return true;
    case "settings":
      deps.openSettings(PLACE_SETTINGS[target.place]);
      return true;
    case "question":
      // Spaces has no Needs you (needsYouInTopbar); the other views do.
      if (deps.view === "spaces")
        return cannot(
          "Spaces has no Needs you. Open Town, Board or Desk to answer it.",
        );
      deps.openQuestion(target.ask_id);
      return true;
    case "doc": {
      const placed = placeWorldDocument(target, deps.world);
      if (typeof placed === "string") return cannot(placed);
      // Spaces has no windows beside it; the document opens over Town.
      if (deps.view === "spaces") deps.setView("town");
      deps.openDocument(placed);
      return true;
    }
    case "library":
      return (
        deps.openLibrary(libraryRequestOf(target)) ||
        cannot("The Library has nothing to show on that host right now.")
      );
    case "file":
      // Code opens it in its project's workbench, on that connection and
      // generation only; it says there what it can't open.
      requestCodeOpen({
        connectionId: target.connection_id,
        generation: target.generation,
        ...(target.workspace_id ? { workspaceId: target.workspace_id } : {}),
        path: target.path,
        ...(target.line ? { line: target.line } : {}),
        label: target.label,
      });
      deps.setView("code");
      return true;
    case "room": {
      const node = deps.world.spaces.find(
        (space) =>
          space.connectionId === target.connection_id &&
          space.nativeId === target.workspace_id,
      );
      if (!node || node.generation !== target.generation)
        return cannot("It is no longer where World saw it.");
      return deps.openFound(node);
    }
    case "agent": {
      const node = deps.world.leaves.find(
        (leaf) =>
          leaf.connectionId === target.connection_id &&
          leaf.nativeId === target.pane_id,
      );
      if (!node || node.generation !== target.generation)
        return cannot("It is no longer where World saw it.");
      const views = worldIntentViews(node);
      const show = target.show;
      // Plain `open agent` shows its Chat, or its terminal when its harness
      // has no Chat; search's default (the terminal) is for a terminal find.
      if (!show)
        return deps.openFound(
          node,
          deps.view !== "spaces" && views.includes("history")
            ? "history"
            : undefined,
        );
      if (deps.view === "spaces") {
        if (show !== "terminal")
          deps.notify(
            "info",
            `Spaces shows ${target.label}'s terminal`,
            `Spaces has no ${SHOW_WORD[show]}; Town, Board and Desk open it in the agent's window.`,
          );
        return deps.openFound(node);
      }
      const wanted = WINDOW_VIEW[show];
      if (views.includes(wanted)) return deps.openFound(node, wanted);
      deps.notify(
        "info",
        `${target.label} has no ${SHOW_WORD[show]} here`,
        "World opened its terminal instead.",
      );
      return deps.openFound(node);
    }
  }
}

/**
 * Whether this page's World object has heard from the target's host yet: a
 * link opened as World starts arrives before its first snapshot. A Library
 * entry also waits until the Library knows what that host has (its first
 * shelf read), so an entry on a host whose agents have stopped still opens.
 * @internal Exported for its unit tests; pages use useWorldOpen.
 */
export function worldOpenReady(
  target: WorldOpenTarget,
  deps: Pick<WorldOpenDeps, "world" | "libraryReady">,
) {
  if (
    target.kind === "view" ||
    target.kind === "question" ||
    target.kind === "settings"
  )
    return true;
  if (target.kind === "library")
    return deps.libraryReady(libraryRequestOf(target));
  const world = deps.world;
  const host = (node: { connectionId: string }) =>
    node.connectionId === target.connection_id;
  return world.spaces.some(host) || world.leaves.some(host);
}

/**
 * Receive open targets while World runs: from the service (its
 * `world_open` control) and from links (the notification hash, or a
 * notification worker's message). Other notification targets go on to the
 * pane notification path as before. A target whose host World (or the
 * Library) has not heard from yet waits for it.
 */
export function useWorldOpen(deps: WorldOpenDeps) {
  const latest = useRef(deps);
  latest.current = deps;
  const waiting = useRef<WorldOpenTarget | null>(null);
  const open = useRef((target: WorldOpenTarget) => {
    const now = latest.current;
    if (!worldOpenReady(target, now)) {
      waiting.current = target;
      return;
    }
    waiting.current = null;
    void openWorldTarget(target, now).catch((cause: unknown) =>
      now.notify(
        "error",
        `Can't open ${target.label}`,
        cause instanceof Error ? cause.message : String(cause),
      ),
    );
  });
  useEffect(() => {
    const stopControl = bridge.onControl((control) => {
      if (control.type === "world_open" && isWorldOpenTarget(control.target))
        open.current(control.target);
    });
    const stopLinks = listenForTaskNotificationActivation((target) => {
      if (isWorldOpenNotification(target)) open.current(target.open);
      else
        window.dispatchEvent(
          new CustomEvent(TASK_NOTIFICATION_ACTIVATE_EVENT, { detail: target }),
        );
    });
    const stopRequests = listenForWorldOpenRequests((target) =>
      open.current(target),
    );
    return () => {
      stopRequests();
      stopControl();
      stopLinks();
    };
  }, []);
  useEffect(() => {
    if (waiting.current) open.current(waiting.current);
  }, [deps.world]);
  useEffect(
    () =>
      latest.current.onLibraryChange(() => {
        if (waiting.current?.kind === "library") open.current(waiting.current);
      }),
    [],
  );
}
