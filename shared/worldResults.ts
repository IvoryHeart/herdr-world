/** Result and wake facts published by World; views never inspect the outbox. */
export type WorldResult = {
  id: string;
  at: number;
  task: string;
  summary: string;
  status: string;
  pr?: number;
  receiver: string;
  decided: "named" | "started-by";
  received_at: number | null;
  wake: { state: string; reason?: string };
  /** Derived from the same published receiver state, independently of send evidence. */
  attention_reason?: string;
};

/** Runtime bindings stay on the service. Only these presentation facts publish. */
export function worldResults(
  rows: readonly {
    id: string;
    at: number;
    task: string;
    summary: string;
    status: string;
    pr?: number;
    owed?: {
      receiver: string;
      decided: "named" | "started-by";
      received_at: number | null;
      wake?: { state: string; reason?: string };
    };
  }[],
  agents?: readonly { agent_id: string; state: string }[],
): WorldResult[] {
  const states = agents
    ? new Map(agents.map((agent) => [agent.agent_id, agent.state]))
    : null;
  return rows.flatMap((row) =>
    row.owed
      ? [
          {
            id: row.id,
            at: row.at,
            task: row.task,
            summary: row.summary,
            status: row.status,
            ...(row.pr ? { pr: row.pr } : {}),
            receiver: row.owed.receiver,
            ...(states && states.get(row.owed.receiver) !== "live"
              ? {
                  attention_reason:
                    "Receiver is gone or cannot be verified on its host; results remain in World",
                }
              : {}),
            decided: row.owed.decided,
            received_at: row.owed.received_at,
            wake: row.owed.wake ?? {
              state: "refused",
              reason: "Wake delivery is unavailable",
            },
          },
        ]
      : [],
  );
}

export function resultNeedsYou(row: WorldResult) {
  return (
    row.received_at === null &&
    (!!row.attention_reason ||
      ["refused", "uncertain", "needs-migration"].includes(row.wake.state) ||
      (row.wake.state === "pending" &&
        /offline|unavailable|unobserved/i.test(row.wake.reason ?? "")))
  );
}
