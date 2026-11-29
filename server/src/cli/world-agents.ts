import { parseCommandArgs, UsageError } from "./command";

export function parseAgentArgs(word: string, args: string[]) {
  const [action, ...rest] = args;
  if (
    (word === "runtime" && action !== "ls") ||
    (word === "agent" &&
      !["ls", "read", "send", "wait", "start"].includes(action ?? ""))
  )
    throw new UsageError(
      `use ${word} ${word === "runtime" ? "ls" : "ls, read, send, wait or start"}`,
    );
  const { values, positionals } = parseCommandArgs(
    rest,
    {
      json: { type: "boolean" },
      ...(action === "ls" && word === "agent"
        ? { connection: { type: "string" as const } }
        : {}),
      ...(action === "read" ? { lines: { type: "string" as const } } : {}),
      ...(action === "wait"
        ? {
            until: { type: "string" as const },
            timeout: { type: "string" as const },
          }
        : {}),
      ...(action === "start"
        ? {
            room: { type: "string" as const },
            name: { type: "string" as const },
            cwd: { type: "string" as const },
          }
        : {}),
    },
    action === "wait" || action === "start" || action === "send"
      ? 2
      : action === "read"
        ? 1
        : 0,
  );
  const params: Record<string, unknown> = {};
  if (values.connection !== undefined) {
    if (!values.connection) throw new UsageError("--connection needs an ID");
    params.connection = values.connection;
  }
  if (["read", "send", "wait"].includes(action!)) {
    if (!positionals[0]) throw new UsageError(`agent ${action} needs TARGET`);
    params.target = positionals[0];
  }
  if (action === "read" && values.lines !== undefined) {
    const lines = Number(values.lines);
    if (!Number.isSafeInteger(lines) || lines < 1 || lines > 10000)
      throw new UsageError("--lines must be an integer from 1 through 10000");
    params.lines = lines;
  }
  if (action === "send") {
    if (!positionals[1]?.trim()) throw new UsageError("agent send needs TEXT");
    params.text = positionals[1];
  }
  if (action === "wait") {
    params.until = values.until ?? "idle";
    if (!["idle", "done", "output"].includes(String(params.until)))
      throw new UsageError("--until must be idle, done or output TEXT");
    if (params.until === "output" ? !positionals[1] : positionals.length > 1)
      throw new UsageError("only --until output takes TEXT");
    if (params.until === "output") params.output = positionals[1];
    const seconds = values.timeout === undefined ? 180 : Number(values.timeout);
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 86400)
      throw new UsageError("--timeout must be positive seconds, at most 86400");
    params.timeout_ms = Math.max(1, Math.ceil(seconds * 1000));
  }
  if (action === "start") {
    if (
      !values.room ||
      positionals.length !== 2 ||
      !positionals[0] ||
      !positionals[1]?.trim()
    )
      throw new UsageError('agent start needs --room ROOM HARNESS "TASK"');
    Object.assign(params, {
      room: values.room,
      harness: positionals[0],
      task: positionals[1],
    });
    for (const key of ["name", "cwd"] as const)
      if (values[key] !== undefined) params[key] = values[key];
  }
  return { command: `${word} ${action}`, params, json: values.json === true };
}

export function agentHuman(command: string, result: unknown): string {
  if (command === "agent read") return (result as { text: string }).text;
  if (command === "agent start") return (result as { target: string }).target;
  if (command === "agent send" || command === "agent wait") {
    const row = result as { target: string; status: string };
    return `${row.target}: ${row.status}`;
  }
  if (command === "agent ls")
    return (
      (
        result as {
          agents: {
            target: string;
            status: string;
            agent: string | null;
            name: string | null;
          }[];
        }
      ).agents
        .map(
          (row) =>
            `${row.target}\t${row.status}\t${row.name ?? row.agent ?? "unknown"}`,
        )
        .join("\n") || "(none)"
    );
  const rows = (
    result as {
      connections: {
        host_id: string;
        host_label: string;
        connection_id: string;
        kind: string;
        version: string | null;
        state: string;
        actionable: boolean;
        agent_verbs: string[];
        manual: string | null;
      }[];
    }
  ).connections;
  const hosts = new Map<string, typeof rows>();
  for (const row of rows) {
    const group = hosts.get(row.host_id) ?? [];
    group.push(row);
    hosts.set(row.host_id, group);
  }
  return (
    [...hosts.values()]
      .map((rows) =>
        [
          rows[0]!.host_label,
          ...rows.map(
            (row) =>
              `  ${row.connection_id}: ${row.kind} ${row.version ?? "(version unknown)"} — ${row.state}, ${row.actionable ? "actionable" : "not actionable"}; agent verbs: ${row.agent_verbs.join(", ") || "none"}${row.manual ? `; manual: ${row.manual}` : ""}`,
          ),
        ].join("\n"),
      )
      .join("\n") || "(none)"
  );
}
