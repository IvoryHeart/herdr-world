import type { AgentWorktreeTarget } from "../../shared/agentWorktree";

export interface ConnectionClient {
  readonly agentWorktree?: AgentWorktreeTarget | null;
  /** A document's folder (#1975): its files are read only inside it. */
  readonly documentFolder?: string;
  readonly connectionId: string;
  readonly generation: number;
  readonly serverRuntimeGeneration: number | null;
  call(
    method: string,
    params?: Record<string, unknown>,
    timeoutMs?: number | null,
    options?: { lane?: "interactive" | "background" },
  ): Promise<any>;
  isCurrent(): boolean;
  acceptsServerGeneration(value: unknown): boolean;
}
