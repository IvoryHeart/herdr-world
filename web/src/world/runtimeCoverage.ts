/** What one host's published snapshot covers, as World counted it. */
export type WorldRuntimeStatusCounts = {
  working: number;
  idle: number;
  blocked: number;
  done: number;
  unknown: number;
};

export type WorldRuntimeWorkspaceCoverage = {
  workspaceId: string;
  tabs: number;
  panes: number;
  agentPanes: number;
  status: WorldRuntimeStatusCounts;
};

export type WorldRuntimeCoverage = {
  workspaces: number;
  tabs: number;
  panes: number;
  agentPanes: number;
  status: WorldRuntimeStatusCounts;
  /** Agents at work by harness, as the service counted them (`at_work`). */
  atWork?: Record<string, number>;
  byWorkspace: WorldRuntimeWorkspaceCoverage[];
};
