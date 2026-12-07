import { useRef, useState, type Ref, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import {
  ChevronDown,
  SquareTerminal,
  FolderTree,
  MessagesSquare,
  FileDiff,
  GitGraph,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import "./InterestButton.css";
import type { InspectorView } from "../workspaceResource";
const INSPECTOR_TAB_LABELS: Partial<Record<InspectorView, string>> = {
  history: "Chat",
  terminal: "Terminal",
  changes: "Changes",
  files: "Files",
  commits: "Commits",
};

/** The Inspector's views as its top selector shows them, Chat first. */
export const INSPECTOR_TAB_ORDER: readonly InspectorView[] = [
  "history",
  "terminal",
  "files",
  "changes",
  "commits",
];

/**
 * The Inspector's one view menu, for a bar too narrow for its tabs: a phone,
 * or a desktop window narrowed until the tabs no longer fit (#1361). Its
 * trigger shows the current view; `bar` gives it the look of the active tab,
 * so the chip left in a narrow desktop bar is the menu. Attention belongs to
 * the window menu.
 */
export function WorkspaceInspectorViewSelect({
  value,
  views,
  historyAvailable,
  bar = false,
  onChange,
}: {
  value: InspectorView;
  /** The views to offer, in the tab bar's order. */
  views: readonly InspectorView[];
  historyAvailable: boolean;
  bar?: boolean;
  onChange(view: InspectorView): void;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const icons = {
    terminal: SquareTerminal,
    files: FolderTree,
    history: MessagesSquare,
    changes: FileDiff,
    commits: GitGraph,
  };
  const Icon = icons[value];
  const trigger = (
    <PopoverTrigger asChild>
      <button
        ref={triggerRef}
        type="button"
        className={
          bar
            ? "is-active workspace-inspector-view-select is-bar"
            : "interest-button workspace-inspector-view-select"
        }
        aria-label={`Inspector view: ${INSPECTOR_TAB_LABELS[value]}`}
        title={`View: ${INSPECTOR_TAB_LABELS[value]}`}
      >
        <Icon size={bar ? 14 : 17} aria-hidden="true" />
        {bar ? <ChevronDown size={11} aria-hidden="true" /> : null}
      </button>
    </PopoverTrigger>
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      {bar ? (
        // Inside the tab bar's frame, so every skin draws it as a tab.
        <div className="workspace-inspector-tabs workspace-inspector-view-menu">
          {trigger}
        </div>
      ) : (
        trigger
      )}
      <PopoverContent
        className="interest-popover"
        align="end"
        collisionPadding={8}
      >
        <div
          className="interest-choices"
          role="group"
          aria-label="Inspector views"
        >
          {views.map((view) => {
            const ViewIcon = icons[view];
            return (
              <button
                type="button"
                key={view}
                className="interest-choice"
                data-view={view}
                aria-pressed={value === view}
                disabled={view === "history" && !historyAvailable}
                onClick={() => {
                  if (view === "history" && !historyAvailable) return;
                  // Let the shared layer restore focus before Chat captures
                  // its new opening origin. Escape/Back keep their policy.
                  flushSync(() => setOpen(false));
                  if (view === "history")
                    triggerRef.current?.focus({ preventScroll: true });
                  onChange(view);
                }}
              >
                <ViewIcon size={15} aria-hidden="true" />
                <span>
                  <b>{INSPECTOR_TAB_LABELS[view]}</b>
                </span>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Keep secondary controls after the four primary views. */
export function WorkspaceInspectorSecondaryControls({
  commitsAvailable,
  view,
  commitsRef,
  onViewChange,
  onKeyDown,
}: {
  commitsAvailable: boolean;
  view: InspectorView;
  commitsRef: Ref<HTMLButtonElement>;
  onViewChange(view: InspectorView): void;
  onKeyDown(event: KeyboardEvent<HTMLButtonElement>): void;
}) {
  return (
    <>
      {commitsAvailable ? (
        <div
          className="workspace-inspector-tabs"
          role="tablist"
          aria-label="Additional Inspector views"
        >
          <button
            ref={commitsRef}
            type="button"
            role="tab"
            aria-label="Commits"
            title="Commits"
            aria-selected={view === "commits"}
            tabIndex={view === "commits" ? 0 : -1}
            className={view === "commits" ? "is-active" : ""}
            onClick={() => onViewChange("commits")}
            onKeyDown={onKeyDown}
          >
            <GitGraph size={14} aria-hidden="true" />
            <span className="workspace-inspector-tab-label">Commits</span>
          </button>
        </div>
      ) : null}
    </>
  );
}

type PrimaryTab = "history" | "terminal" | "files" | "changes";
const PRIMARY_TABS = [
  { view: "history", label: "Chat", Icon: MessagesSquare },
  { view: "terminal", label: "Terminal", Icon: SquareTerminal },
  { view: "files", label: "Files", Icon: FolderTree },
  { view: "changes", label: "Changes", Icon: FileDiff },
] as const;

/** One selector in the window's top bar, Chat first: Chat, Terminal, Files,
 * Changes (then Commits). When the bar is too narrow for the tabs, the view
 * menu replaces them. */
export function WorkspaceInspectorTabs({
  hidden,
  view,
  shown,
  historyAvailable,
  changeCount,
  refs,
  onViewChange,
  onKeyDown,
}: {
  hidden: boolean;
  view: InspectorView;
  shown: Record<PrimaryTab, boolean>;
  historyAvailable: boolean;
  changeCount: number;
  refs: Record<PrimaryTab, Ref<HTMLButtonElement>>;
  onViewChange: (view: InspectorView) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
}) {
  return (
    <div className="workspace-inspector-tabs" role="tablist" hidden={hidden}>
      {PRIMARY_TABS.map(({ view: tab, label, Icon }) => {
        if (!shown[tab]) return null;
        const chat = tab === "history";
        return (
          <button
            key={tab}
            ref={refs[tab]}
            type="button"
            role="tab"
            aria-label={label}
            title={
              !chat
                ? label
                : historyAvailable
                  ? "Agent conversation"
                  : "Select an agent pane to chat with it"
            }
            aria-selected={view === tab}
            tabIndex={view === tab ? 0 : -1}
            className={view === tab ? "is-active" : ""}
            disabled={chat && !historyAvailable && view !== "history"}
            onClick={() => {
              if (!chat || historyAvailable) onViewChange(tab);
            }}
            onKeyDown={onKeyDown}
          >
            <Icon size={14} aria-hidden="true" />
            <span className="workspace-inspector-tab-label">{label}</span>
            {tab === "changes" && changeCount > 0 ? (
              <span className="workspace-inspector-count">{changeCount}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
