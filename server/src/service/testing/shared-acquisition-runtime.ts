import {
  createHerdrRuntimePorts,
  createTuiPassThrough,
} from "../../adapters/herdr-runtime";
import type { ServerWebSocket } from "bun";
import type { LegacyConnectionRuntime } from "../../connections/runtime";
import type { HerdrRuntimeOptions, Scheduler } from "../ports";
import { hostFixture } from "../../../../web/src/store/testing/syntheticHosts";
import type { Pane } from "../../../../web/src/types";
import { deskSessionFingerprint } from "../../world/desk-observation";

/** The composition root uses this clock; only the test advances acquisition. */
export class AcquisitionClock implements Scheduler {
  now = 0;
  readonly jobs = new Set<{ at: number; callback: () => void }>();
  private readonly waiting = new Set<() => void>();
  schedule(callback: () => void, ms: number) {
    const job = { at: this.now + ms, callback };
    this.jobs.add(job);
    for (const resolve of this.waiting) resolve();
    this.waiting.clear();
    return { cancel: () => this.jobs.delete(job) };
  }
  /** Resolves when the next job is scheduled. */
  scheduled() {
    return new Promise<void>((resolve) => this.waiting.add(resolve));
  }
  /** A job is due within `ms` of now. */
  dueWithin(ms: number) {
    return [...this.jobs].some((job) => job.at - this.now <= ms);
  }
  async advance(ms: number) {
    this.now += ms;
    const due = [...this.jobs].filter((job) => job.at <= this.now);
    await Promise.all(
      due.map(async (job) => {
        if (this.jobs.delete(job)) await job.callback();
      }),
    );
  }
}

/** Synthetic external runtimes only; the World observer/dispatcher remain real. */
export class AcquisitionHost {
  readonly model;
  readonly calls: string[] = [];
  stats = 0;
  screens = 0;
  screenText = "synthetic shared screen";
  turns = 0;
  turnMetadata = 0;
  readonly instances: HerdrRuntimeOptions[] = [];
  failNext = new Set<string>();
  pending?: { method: string; arrived(): void; promise: Promise<void> };
  /** The browser count World last told this host's runtimes. */
  browserClients: number | undefined;
  private readonly clientWaiters = new Set<{
    count: number;
    resolve(): void;
  }>();
  constructor(readonly id: string) {
    this.model = hostFixture(id, 1);
    for (const pane of this.model.panes)
      if (pane.agent)
        pane.agent_session = Object.assign(pane.agent_session!, {
          source: "reported",
          kind: "id",
          agent: pane.agent,
        });
  }
  pane(name: string): Pane {
    return this.model.panes.find(
      (pane) => pane.pane_id === `p-${this.id}-${name}`,
    )!;
  }
  /** Resolves once World has told this host it has `count` browsers. */
  browserClientCount(count: number): Promise<void> {
    if (this.browserClients === count) return Promise.resolve();
    return new Promise((resolve) => this.clientWaiters.add({ count, resolve }));
  }
  emit(event: string, data: Record<string, unknown>) {
    const options = this.instances[this.instances.length - 1]!;
    options.onEvent({ event, data }, options.identity!);
  }
  frame(control: unknown) {
    this.instances[this.instances.length - 1]!.broadcast!(
      JSON.stringify({ control }),
      "synthetic-control",
    );
  }
  runtime(options: HerdrRuntimeOptions): LegacyConnectionRuntime {
    this.instances.push(options);
    const call = async (
      method: string,
      params: Record<string, unknown> = {},
    ) => {
      this.calls.push(method);
      if (this.failNext.delete(method))
        throw new Error("synthetic transient read failure");
      const pending = this.pending;
      if (pending?.method === method) {
        this.pending = undefined;
        pending.arrived();
        await pending.promise;
      }
      if (method === "workspace.list")
        return { workspaces: structuredClone(this.model.workspaces) };
      if (method === "tab.list")
        return { tabs: structuredClone(this.model.tabs) };
      if (method === "pane.list")
        return { panes: structuredClone(this.model.panes) };
      if (method === "agent.list")
        return {
          agents: structuredClone(
            this.model.panes.filter((pane) => pane.agent),
          ),
        };
      if (method === "pane.layout") {
        const pane = this.model.panes.find(
          (pane) => pane.pane_id === params.pane_id,
        );
        if (!pane) throw new Error("synthetic pane not found");
        return { layout: structuredClone(this.model.layouts.get(pane.tab_id)) };
      }
      if (method === "pane.get")
        return {
          pane: structuredClone(
            this.model.panes.find((pane) => pane.pane_id === params.pane_id),
          ),
        };
      if (method === "pane.read") {
        this.screens++;
        return { text: this.screenText };
      }
      throw new Error(`Unexpected synthetic Herdr method: ${method}`);
    };
    const reply = (socket: ServerWebSocket<unknown>, id: string | null) =>
      options.safeSend(
        socket,
        JSON.stringify({
          id,
          connection_id: this.id,
          connection_generation: options.connectionGeneration,
          result: {},
        }),
      );
    const herdr = {
      call,
      ping: async () => ({ version: "0.9.3", protocol: 14 }),
    };
    const terminalBridge = {
      handleTerminalRpc: async (socket: ServerWebSocket<unknown>, id: string) =>
        reply(socket, id),
      navigationMode: async () => "shared",
      tabMoveSupported: async () => true,
      endpointAvailability: () =>
        structuredClone(this.model.endpointAvailability),
      statusTerminals: () => [],
      viewedTerminals: () => [],
      cleanupWs() {},
      dispose() {},
      browserClientCountChanged: (count: number) => {
        this.browserClients = count;
        for (const waiter of this.clientWaiters)
          if (waiter.count === count) {
            this.clientWaiters.delete(waiter);
            waiter.resolve();
          }
      },
    };
    return {
      ...createHerdrRuntimePorts({
        client: herdr,
        terminalBridge: () => terminalBridge,
      }),
      tui: createTuiPassThrough("herdr", herdr),
      identity: options.identity,
      async startTransport() {},
      startBackground() {},
      async stop() {},
      sshHost: () => undefined,
      herdr,
      handleSettingsRpc: reply,
      terminalBridge,
      worktreeParents: { enrichWorkspaceList: async (value: unknown) => value },
      status: {
        enrichWorkspacesWithGitStatus: async (value: unknown) => value,
      },
      agentSessions: {
        enrichActivity: async (raw: { agents: Pane[] }) => {
          this.stats++;
          return {
            ...raw,
            agents: raw.agents.map((pane) => ({
              ...pane,
              last_activity_at: this.model.activity.get(pane.pane_id),
            })),
          };
        },
        readTurn: async (params: {
          pane_id: string;
          metadata_only?: boolean;
        }) => {
          if (params.metadata_only) {
            this.turnMetadata++;
            return { turn: { started_at: null, ended_at: null } };
          }
          this.turns++;
          const pane = this.model.panes.find(
            (pane) => pane.pane_id === params.pane_id,
          )!;
          return {
            turn: { turn_id: "synthetic-turn", summary: "Shared receipt" },
            agent_session_fingerprint: deskSessionFingerprint(
              pane.agent_session,
            ),
          };
        },
      },
    } as unknown as LegacyConnectionRuntime;
  }
}
