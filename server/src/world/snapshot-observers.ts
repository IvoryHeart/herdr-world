type Row = Record<string, unknown>;
export type Fresh = (
  connectionId: string,
  generation: number,
  panes: readonly Row[],
  observedAt: number,
  agents: readonly Row[],
  topology?: { workspaces?: readonly Row[]; tabs?: readonly Row[] },
) => void;
export type Complete = (
  connectionId: string,
  generation: number,
  panes: readonly Row[],
  /** When the read began (wall clock, ms): it witnesses nothing earlier. */
  readAt: number,
  /** The same read's tab rows, when it listed them. */
  tabs?: readonly Row[],
) => void;

/** A presentation bound or malformed reply cannot witness terminal absence. */
export function complete(
  observer: Complete | undefined,
  lease: { connectionId: string; generation: number },
  value: unknown,
  readAt: number,
  tabValue?: unknown,
) {
  const panes = (value as { panes?: unknown } | null)?.panes;
  const tabs = (tabValue as { tabs?: unknown } | null)?.tabs;
  if (Array.isArray(panes))
    observer?.(
      lease.connectionId,
      lease.generation,
      panes.filter(
        (row): row is Row =>
          !!row && typeof row === "object" && !Array.isArray(row),
      ),
      readAt,
      Array.isArray(tabs)
        ? tabs.filter(
            (row): row is Row =>
              !!row && typeof row === "object" && !Array.isArray(row),
          )
        : undefined,
    );
}
