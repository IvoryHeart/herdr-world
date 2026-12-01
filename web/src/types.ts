import type { WorldAgentStatus } from "../../shared/agentStatus";
import type { WorldLeafFacts } from "../../shared/worldFacts";
// Shapes confirmed against a running Herdr 0.7.0 server (protocol 14).

export interface WorktreeInfo {
  repo_key: string;
  repo_name: string;
  repo_root: string;
  checkout_path: string;
  is_linked_worktree: boolean;
  // Added by Herdr World when a linked worktree was created from a specific
  // workspace. Herdr itself currently exposes repository identity only.
  parent_workspace_id?: string;
  gui_settings_key?: string;
  worktree_hooks_enabled?: boolean;
  git_status?: GitStatusSummary;
}

export interface GitStatusSummary {
  branch?: string;
  upstream?: string;
  ahead: number;
  behind: number;
  staged: number;
  unstaged: number;
  untracked: number;
  conflicted: number;
  /** Files with any change, each counted once; World counts them. */
  changed: number;
  dirty: boolean;
  error?: string;
}

export interface ExistingWorktree {
  path: string;
  branch?: string;
  is_bare: boolean;
  is_detached: boolean;
  is_prunable: boolean;
  is_linked_worktree: boolean;
  open_workspace_id?: string;
  label: string;
}

export interface WorktreeList {
  type: "worktree_list";
  source: {
    repo_key: string;
    repo_name: string;
    repo_root: string;
    source_checkout_path: string;
    source_workspace_id?: string;
  };
  worktrees: ExistingWorktree[];
}

export interface Workspace {
  workspace_id: string;
  number: number;
  label: string;
  focused: boolean;
  pane_count: number;
  tab_count: number;
  cwd?: string;
  active_tab_id?: string;
  agent_status: string;
  worktree?: WorktreeInfo;
  /**
   * The runtime gave the room no name; World named it for display from this
   * evidence (herdr-core's unnamed app spaces). Never written back.
   */
  label_derived_from?: "folder" | "tab" | "agent";
  /** Its one name, published by World (shared/worldFacts.ts). */
  name?: string;
  /**
   * Why the room can't be renamed or closed from World now (herdr-core's
   * shared app layout and folder rooms); absent when it can.
   */
  rename_refusal?: string;
  close_refusal?: string;
}

export interface Tab {
  tab_id: string;
  workspace_id: string;
  number: number;
  label: string;
  /** Its one name (a Town desk's), published by World (shared/worldNames.ts). */
  name?: string;
  focused: boolean;
  pane_count: number;
  agent_status: string;
}

export interface AgentSessionIdentity {
  readonly source: string;
  readonly agent: string;
  readonly kind: string;
  readonly value: string;
}

export interface Pane {
  pane_id: string;
  terminal_id: string;
  workspace_id: string;
  tab_id: string;
  focused: boolean;
  /** World's agent seated here (world-agent-identity), as World publishes it. */
  agent_id?: string;
  /**
   * "Same agent as …?": the earlier agent World offers this one as; only
   * the user's choice binds it (world-agent-identity 9.1).
   */
  agent_offer?: { agent_id: string; name: string | null };
  cwd?: string;
  foreground_cwd?: string;
  agent?: string;
  /** Captured runtime identity when available; never inferred from a pane ID. */
  agent_session?: { value?: string };
  /** Optional display-safe agent label supplied by Herdr. */
  display_agent?: string;
  /** The name Herdr gives this agent ("reviewer"), joined from agent.list. */
  agent_name?: string;
  /** Its one name, published by World (shared/worldNames.ts). */
  name?: string;
  /**
   * Its kind, title, task summary and labels, published by World
   * (shared/worldFacts.ts); views read them and never derive one.
   */
  facts?: WorldLeafFacts;
  /** Optional model metadata; absent when the runtime does not report it. */
  model?: string;
  model_name?: string;
  /** Optional bounded task metadata produced through Herdr pane metadata. */
  task_summary?: string;
  /** Runtime-provided labels for known semantic agent states. */
  state_labels?: Record<string, string>;
  agent_status: string;
  /** Its status, published by World (shared/agentStatus.ts). */
  status?: WorldAgentStatus;
  /**
   * The terminal's own name from its runtime (a herdr-core terminal's name),
   * labelling a plain terminal in every view. Herdr TUI panes give none.
   */
  label?: string;
  /** Present only on herdr-core terminals (watched and typed into through world.core.*). */
  runtime?: "herdr-core";
  /** Opaque binding to the addressed core program and foreground. */
  core_recipient?: string;
  /** herdr-core: why a blocked program waits (permission, question, auth). */
  blocked_kind?: string;
  /** herdr-core: the program's own status message (OSC 7501 `msg`). */
  status_message?: string;
  /** herdr-core agents: core's turn counter (it rises as a turn ends). */
  turn?: number;
  /** herdr-core: the last turn a person saw in any Herdr client (`herdr.seen`). */
  seen_turn?: number;
  /** herdr-core: a favourite in every Herdr client (`herdr.pinned`). */
  favourite?: boolean;
  /**
   * herdr-core: the service's fingerprint of the program in this terminal
   * (core, address, pid, program); a verified ask from it carries the same.
   */
  core_occupant_fingerprint?: string;
  /** Herdr agent.list state-change sequence, scoped to this server lifetime. */
  state_change_seq?: number;
  /** Session file modification time in epoch milliseconds, from the bridge. */
  last_activity_at?: number;
  revision: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutPane {
  pane_id: string;
  focused: boolean;
  rect: Rect;
}

export interface LayoutSplit {
  id: string;
  direction: "right" | "down";
  ratio: number;
  rect: Rect;
}

export interface PaneLayout {
  workspace_id: string;
  tab_id: string;
  zoomed: boolean;
  area: Rect;
  focused_pane_id: string;
  panes: LayoutPane[];
  splits: LayoutSplit[];
}

export interface PaneRead {
  pane_id: string;
  workspace_id: string;
  tab_id: string;
  source: string;
  format: string;
  text: string;
  revision: number;
  truncated: boolean;
}

export interface FileExplorerEntry {
  name: string;
  path: string;
  type: "directory" | "file" | "symlink";
  size: number;
  mtime_ms: number;
  hidden: boolean;
  ignored?: boolean;
}

export interface FileExplorerList {
  workspace_id: string;
  repo_name?: string;
  checkout_path: string;
  root: string;
  path: string;
  entries: FileExplorerEntry[];
  truncated: boolean;
}

export interface FilePreview {
  file_location?: { root: string; label: string; branch?: string };
  workspace_id: string;
  repo_name?: string;
  checkout_path: string;
  root: string;
  path: string;
  // Omitted for regular files; "directory" targets have no previewable
  // content and always report a null text.
  type?: "file" | "directory";
  size: number;
  mtime_ms: number;
  text: string | null;
  binary: boolean;
  mime_type?: string;
  image_data_url?: string;
  truncated: boolean;
  resource_revision?: number;
}

export interface FileSearchResponse {
  workspace_id: string;
  root: string;
  results: { path: string; line?: number; snippet?: string }[];
  truncated: boolean;
}

export type GitDiffKind =
  | "staged"
  | "unstaged"
  | "untracked"
  | "conflicted"
  | "branch"
  | "last-step";

export interface GitDiffEntry {
  path: string;
  old_path?: string;
  kind: GitDiffKind;
  status: string;
  additions?: number;
  deletions?: number;
  binary?: boolean;
  generated?: boolean;
  file_size?: number;
  mtime_ms?: number;
  size?: number;
}

export interface GitDiffSummary {
  workspace_id: string;
  repo_name?: string;
  root: string;
  mode?: "working" | "branch-main" | "last-step";
  base?: string;
  base_branches?: string[];
  baseline_available?: boolean;
  snapshot_id?: string;
  entries: GitDiffEntry[];
  counts: Record<GitDiffKind, number>;
}

export interface GitDiffFile {
  workspace_id: string;
  root: string;
  path: string;
  kind: GitDiffKind;
  diff: string;
  patch_size?: number;
  deferred?: boolean;
  truncated: boolean;
}

// Raw list responses
export interface WorkspaceList {
  type: "workspace_list";
  /** Studio bridge metadata, absent on older bridges (shared navigation). */
  navigation_mode?: "browser-local" | "shared";
  workspaces: Workspace[];
}
export interface TabList {
  type: "tab_list";
  tabs: Tab[];
}
export interface PaneList {
  type: "pane_list";
  panes: Pane[];
}
