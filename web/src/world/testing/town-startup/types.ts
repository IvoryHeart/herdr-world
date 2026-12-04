export type StartupRequest = { path: string; at: number };
export type StartupRpc = { method: string; at: number };
export type StartupResource = { path: string; start: number; bytes: number };
export type StartupSample = {
  rate: number;
  run: number;
  firstDraw: number;
  firstFrame: number;
  interactive: number;
  before: { requests: StartupRequest[]; rpcs: StartupRpc[] };
  resources: StartupResource[];
  requests: StartupRequest[];
  rpcs: StartupRpc[];
  errors: string[];
  hiddenSidebarNodes: number;
  terminals: number;
  calls: string[];
};
