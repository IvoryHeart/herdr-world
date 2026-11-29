import type { RuntimeAgentWrites, OperationOptions } from "./runtime-ports";
import type { TuiControlClient } from "./herdr-runtime";

/** Native agent writes live behind the typed TUI port, never tui.call in World. */
export function herdrAgentWrites(client: TuiControlClient): RuntimeAgentWrites {
  const call = (
    method: string,
    params: Record<string, unknown>,
    options?: OperationOptions,
  ) =>
    client.call(
      method,
      params,
      options?.timeoutMs,
      options?.beforeSend,
      options?.signal,
    );
  const message = (error: unknown) =>
    error instanceof Error ? error.message : String(error);
  return {
    async sendAgent({ target, text }, options) {
      try {
        const result = await call("agent.prompt", { target, text }, options);
        if (result?.agent?.pane_id !== target)
          return {
            status: "uncertain",
            message: "Herdr did not confirm the addressed submission",
          };
        return { status: "sent" };
      } catch (error) {
        const why = message(error);
        if (/^agent_blocked:/.test(why))
          return {
            status: "refused",
            message:
              "blocked: read the target and ask the owner; no permission override",
          };
        if (
          /^(?:agent_not_found|agent_not_interactive|agent_pane_busy|invalid_params):/.test(
            why,
          )
        )
          return { status: "refused", message: why };
        // Includes transport timeouts and post-submission readiness failures.
        return { status: "uncertain", message: why };
      }
    },
    async waitAgent(request, options) {
      try {
        if (request.until === "output") {
          await call(
            "pane.wait_for_output",
            {
              pane_id: request.target,
              source: "visible",
              strip_ansi: true,
              match: { type: "substring", value: request.output },
              timeout_ms: request.timeout_ms,
            },
            options,
          );
          return { status: "output" };
        }
        const reply = await call(
          "agent.wait",
          {
            target: request.target,
            until:
              request.until === "idle" ? ["idle", "done", "blocked"] : ["done"],
            timeout_ms: request.timeout_ms,
          },
          options,
        );
        if (typeof reply?.agent?.agent_status !== "string")
          throw new Error("Herdr did not report the waited agent's state");
        return { status: reply.agent.agent_status };
      } catch (error) {
        if (/^timeout:/.test(message(error)))
          return { status: "waiting", timed_out: true };
        throw error;
      }
    },
    async startAgent(request, options) {
      if (!["claude", "codex"].includes(request.harness))
        return {
          status: "refused",
          message: `launch-time task not supported for harness ${request.harness}`,
        };
      const created = await call(
        "tab.create",
        {
          workspace_id: request.workspace_id,
          label: request.name ?? request.harness,
          focus: false,
          ...(request.cwd ? { cwd: request.cwd } : {}),
        },
        options,
      );
      const pane = created?.root_pane;
      if (
        typeof pane?.pane_id !== "string" ||
        typeof pane?.terminal_id !== "string"
      )
        return {
          status: "uncertain",
          message: "Herdr did not identify the new tab",
        };
      const identity = {
        pane_id: pane.pane_id as string,
        terminal_id: pane.terminal_id as string,
      };
      try {
        // Native output wait, not a shell-read polling loop. agent.start also
        // checks that this exact terminal is still at its interactive prompt.
        await call(
          "pane.wait_for_output",
          {
            pane_id: identity.pane_id,
            source: "visible",
            strip_ansi: true,
            match: { type: "regex", value: "(?m)[#$%>❯] ?$" },
            timeout_ms: 15000,
          },
          { ...options, beforeSend: () => options?.beforeSend?.() },
        );
        const task = request.task.startsWith("-")
          ? ` ${request.task}`
          : request.task;
        const reply = await call(
          "agent.start",
          {
            pane_id: identity.pane_id,
            kind: request.harness,
            name:
              request.name ??
              `world-${identity.pane_id.replace(/[^a-z0-9]/g, "-")}`.slice(
                0,
                32,
              ),
            args: [task],
            timeout_ms: 45000,
          },
          options,
        );
        if (reply?.agent?.pane_id !== identity.pane_id)
          return {
            ...identity,
            status: "uncertain",
            message: "Herdr did not confirm the launched agent",
          };
        return { ...identity, status: "started" };
      } catch (error) {
        return {
          ...identity,
          status: "uncertain",
          message: `A tab was created; inspect it before starting again: ${message(error)}`,
        };
      }
    },
  };
}
