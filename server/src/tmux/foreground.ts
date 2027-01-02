/** Foreground group leaders, from one bounded host ps read, keyed by tty. */
export function tmuxForegrounds(
  text: string,
): Map<string, { pid: number; started: string; program: string }> {
  const rows = new Map<
    string,
    { pid: number; started: string; program: string }
  >();
  const ambiguous = new Set<string>();
  for (const line of text.split("\n")) {
    const match =
      /^\s*(\d+)\s+(\d+)\s+(-?\d+)\s+(\S+)\s+(\S+\s+\S+\s+\d+\s+\d\d:\d\d:\d\d\s+\d{4})\s+(.+)$/.exec(
        line,
      );
    if (!match) continue;
    const [, pid, pgid, foreground, tty, started, program] = match;
    if (pid !== pgid || pgid !== foreground || tty === "?") continue;
    if (rows.has(tty!)) ambiguous.add(tty!);
    rows.set(tty!, { pid: Number(pid), started: started!, program: program! });
  }
  for (const tty of ambiguous) rows.delete(tty);
  return rows;
}

export const TMUX_PS = ["ps", "-axo", "pid=,pgid=,tpgid=,tty=,lstart=,comm="];

/** Only a positively named tmux client can witness an outer terminal link. */
export function tmuxClientForeground(
  processes: readonly { pid?: unknown; name?: unknown }[],
) {
  const process = processes.length === 1 ? processes[0] : undefined;
  return typeof process?.pid === "number" &&
    Number.isSafeInteger(process.pid) &&
    typeof process.name === "string" &&
    process.name.split("/").at(-1) === "tmux"
    ? { pid: process.pid, name: process.name }
    : undefined;
}
