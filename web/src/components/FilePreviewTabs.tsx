import { File, X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import type { ResourceFileTabs } from "../workspaceResource";
import "./FilePreviewTabs.css";

export function FilePreviewTabs({
  tabs,
  panelId,
  onSelect,
  onPin,
  onClose,
  onEmptyFocus,
  dirty,
  labels,
}: {
  tabs: ResourceFileTabs;
  panelId: string;
  /** Tabs holding changes not saved yet, marked with a dot. */
  dirty?: ReadonlySet<string>;
  /** Names for tabs that are not files, by their path. */
  labels?: ReadonlyMap<string, string>;
  onSelect: (path: string) => void;
  onPin: (path: string) => void;
  onClose: (path: string) => void;
  onEmptyFocus: () => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [tabs.activePath]);
  const focus = (path: string) => {
    const index = tabs.paths.indexOf(path);
    const buttons =
      listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]');
    buttons?.[index]?.focus();
  };
  const close = (path: string, restoreFocus: boolean) => {
    const index = tabs.paths.indexOf(path);
    const next =
      path === tabs.activePath
        ? (tabs.paths[index + 1] ?? tabs.paths[index - 1])
        : tabs.activePath;
    onClose(path);
    if (restoreFocus) {
      // Focus before React removes this tab; a neighboring DOM node survives.
      if (next) focus(next);
      else requestAnimationFrame(onEmptyFocus);
    }
  };
  if (!tabs.paths.length) return null;
  return (
    <div
      className="file-preview-tabs"
      role="tablist"
      aria-label="Open files"
      ref={listRef}
    >
      {tabs.paths.map((path, index) => {
        const label = labels?.get(path);
        const name = label ?? (path.split("/").pop() || path);
        const duplicateName = tabs.paths.some(
          (other) => other !== path && other.split("/").pop() === name,
        );
        const parent = label ? "" : path.slice(0, -(name.length + 1));
        const active = path === tabs.activePath;
        const preview = path === tabs.previewPath;
        const unsaved = dirty?.has(path) ?? false;
        return (
          <div
            className={`file-preview-tab ${active ? "is-active" : ""} ${preview ? "is-preview" : ""}`}
            key={path}
            role="presentation"
            data-file-preview-tab=""
            onAuxClick={(event) => {
              if (event.button !== 1) return;
              event.preventDefault();
              close(path, event.currentTarget.contains(document.activeElement));
            }}
            onMouseDown={(event) => {
              if (event.button === 1) event.preventDefault();
            }}
          >
            <button
              type="button"
              role="tab"
              id={`${id}-${index}`}
              aria-controls={panelId}
              aria-selected={active}
              aria-label={
                unsaved ? `${label ?? path} (unsaved changes)` : (label ?? path)
              }
              title={
                preview
                  ? `${path} · Double-click to keep open`
                  : unsaved
                    ? `${path} · Unsaved changes`
                    : (label ?? path)
              }
              aria-description={
                preview
                  ? "Temporary preview. Press Enter to keep open."
                  : undefined
              }
              tabIndex={active ? 0 : -1}
              className="file-preview-tab-select"
              onClick={() => onSelect(path)}
              onDoubleClick={() => onPin(path)}
              onKeyDown={(event) => {
                const nextIndex =
                  event.key === "ArrowRight"
                    ? (index + 1) % tabs.paths.length
                    : event.key === "ArrowLeft"
                      ? (index - 1 + tabs.paths.length) % tabs.paths.length
                      : event.key === "Home"
                        ? 0
                        : event.key === "End"
                          ? tabs.paths.length - 1
                          : undefined;
                if (nextIndex !== undefined) {
                  event.preventDefault();
                  event.stopPropagation();
                  const next = tabs.paths[nextIndex]!;
                  onSelect(next);
                  focus(next);
                } else if (event.key === "Delete") {
                  event.preventDefault();
                  event.stopPropagation();
                  close(path, true);
                } else if (event.key === "Enter" && preview) {
                  event.preventDefault();
                  event.stopPropagation();
                  onPin(path);
                }
              }}
            >
              <File size={13} aria-hidden="true" />
              <span className="file-preview-tab-name">{name}</span>
              {unsaved ? (
                <span className="file-preview-tab-unsaved" aria-hidden="true">
                  ●
                </span>
              ) : null}
              {duplicateName && parent ? (
                <span className="file-preview-tab-parent">{parent}</span>
              ) : null}
            </button>
            <button
              type="button"
              className="file-preview-tab-close"
              aria-label={`Close ${label ?? path}`}
              title="Close file (Delete on tab)"
              tabIndex={active ? 0 : -1}
              onClick={(event) =>
                close(path, event.currentTarget === document.activeElement)
              }
            >
              <X size={13} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
