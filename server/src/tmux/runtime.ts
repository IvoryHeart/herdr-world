import { createHash } from "node:crypto";
import { basename } from "node:path";
import { HARNESS_REGISTRY } from "../../../shared/harnessRegistry";
import type {
  DeskRuntimeReader,
  RuntimeOperations,
  RuntimeRow,
} from "../adapters/runtime-ports";
import { agentStatus } from "../../../shared/agentStatus";
import type { RuntimeDesk } from "../../../shared/runtimeDesks";
import {
  createAgentSessionFileAccess,
  type AgentSessionFileAccess,
} from "../agent/session-file-access";
import {
  readProcessClaim,
  type ProcessClaim,
} from "../world/process-conversations";
import { systemClock } from "../service/clock";
import type {
  ConnectionRuntime,
  ConnectionRuntimeContext,
} from "../connections/manager";
import type { TmuxConnectionProfile } from "../connections/profiles";
import { connectionIdentityForProfile } from "../connections/profile-creation";
import type { Scheduler } from "../service/clock";
import { sshReadCommandArgv } from "../terminal/ssh-command";
import { runSshCommand } from "../terminal/ssh-sessions";
import { shQuote } from "../utils/process-utils";
import { tmuxAdapter } from "./adapter";
import { watchTmux } from "./watch";
import { tmuxForegrounds, TMUX_PS } from "./foreground";

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_PANES = 2048;
const SEP = "\x1f";
const FIELDS = [
  "session_id",
  "session_name",
  "window_id",
  "window_name",
  "pane_id",
  "pane_pid",
  "pane_current_command",
  "pane_current_path",
  "pane_width",
  "pane_height",
  "pane_program_state",
  "pid",
  "start_time",
  "socket_path",
  "version",
  "pane_tty",
];
const FORMAT = FIELDS.map((field) => `#{${field}}`).join(SEP);
export type TmuxRun = (argv: string[]) => Promise<string>;

/** Bounded, cancellable read; SSH uses World's existing OpenSSH route. */
function tmuxRunner(scheduler: Scheduler, signal: AbortSignal): TmuxRun {
  const execute: TmuxRun = async (argv) =>
    (
      await runSshCommand(argv, async (command, _remaining, sshSignal) => {
        const controller = new AbortController();
        const abort = () => controller.abort();
        signal.addEventListener("abort", abort, { once: true });
        sshSignal?.addEventListener("abort", abort, { once: true });
        if (signal.aborted || sshSignal?.aborted) abort();
        const deadline = scheduler.schedule(abort, 8000);
        let process: ReturnType<typeof Bun.spawn> | undefined;
        try {
          process = Bun.spawn(command, {
            signal: controller.signal,
            stdin: "ignore",
            stdout: "pipe",
            stderr: "pipe",
          });
          let bytes = 0;
          const read = async (stream: ReadableStream<Uint8Array>) => {
            const chunks: Uint8Array[] = [];
            for await (const chunk of stream) {
              bytes += chunk.length;
              if (bytes > MAX_BYTES) {
                abort();
                throw new Error(
                  "tmux read exceeded its byte bound; listing incomplete",
                );
              }
              chunks.push(chunk);
            }
            return Buffer.concat(chunks).toString("utf8");
          };
          const [code, stdout] = await Promise.all([
            process.exited,
            read(process.stdout as ReadableStream<Uint8Array>),
            read(process.stderr as ReadableStream<Uint8Array>),
          ]);
          if (code !== 0) throw new Error("tmux is not answering on this host");
          return { code, stdout, stderr: "" };
        } finally {
          deadline.cancel();
          signal.removeEventListener("abort", abort);
          sshSignal?.removeEventListener("abort", abort);
          if (controller.signal.aborted)
            try {
              process?.kill();
            } catch {
              /* already exited */
            }
        }
      })
    ).stdout;
  let pending = 0;
  let tail = Promise.resolve();
  return (argv) => {
    if (pending >= 16)
      return Promise.reject(new Error("tmux reader is busy; try again"));
    pending++;
    const work = tail.then(() => {
      signal.throwIfAborted();
      return execute(argv);
    });
    tail = work.then(
      () => {},
      () => {},
    );
    return work.finally(() => {
      pending--;
    });
  };
}

/** @internal Native argv seam; no write or lifecycle operation is exposed. */
export function tmuxArgv(
  profile: TmuxConnectionProfile,
  args: string[],
): string[] {
  const argv = [
    "tmux",
    "-N",
    ...(profile.tmux_socket_path ? ["-S", profile.tmux_socket_path] : []),
    ...args,
  ];
  return tmuxHostArgv(profile, argv);
}
function tmuxHostArgv(
  profile: TmuxConnectionProfile,
  argv: string[],
): string[] {
  return profile.type === "ssh"
    ? sshReadCommandArgv(
        profile.ssh_destination!,
        argv.map(shQuote).join(" "),
        [],
        "tmux-read",
      )
    : argv;
}

/** @internal OSC state translation fixture; no screen-derived state. */
export function tmuxState(value: string) {
  return ["working", "idle", "blocked", "done", "error"].includes(value)
    ? value
    : "unknown";
}

export type TmuxRuntime = ConnectionRuntime & {
  operations: RuntimeOperations & DeskRuntimeReader;
  readScreen(pane: string, occupant: string): Promise<{ text: string }>;
  processConversation(pane: string, harness: string): Promise<ProcessClaim>;
};

export function createTmuxRuntime(args: {
  profile: TmuxConnectionProfile;
  context: ConnectionRuntimeContext;
  scheduler: Scheduler;
  changed(): void;
  failed(error: unknown): void;
  run?: TmuxRun;
  files?: AgentSessionFileAccess;
  now?: () => number;
}): TmuxRuntime {
  const { profile, context, scheduler } = args;
  const controller = new AbortController();
  const run = args.run ?? tmuxRunner(scheduler, controller.signal);
  const files =
    args.files ??
    (args.run
      ? undefined
      : createAgentSessionFileAccess({
          sshHost: profile.type === "ssh" ? profile.ssh_destination : undefined,
          now: args.now ?? systemClock.now,
          shQuote,
          runBinaryProcessWithTimeout: async (argv) => {
            if (stopped || !context.isCurrent())
              throw new Error("tmux generation retired");
            return {
              code: 0,
              stdout: Buffer.from(await run(tmuxHostArgv(profile, argv))),
              stderr: "",
            };
          },
        }));
  let stopped = false;
  let signature: string | undefined;
  let timer: ReturnType<Scheduler["schedule"]> | undefined;
  let watcher: ReturnType<typeof watchTmux> | undefined;
  let listing:
    | Promise<{
        workspaces: RuntimeRow[];
        tabs: RuntimeRow[];
        panes: RuntimeRow[];
      }>
    | undefined;
  const call = async (argv: string[]) => {
    if (!profile.enabled || stopped || !context.isCurrent())
      throw new Error("tmux watching is off or retired");
    return run(tmuxArgv(profile, argv));
  };
  const check = (value: string) => {
    if (!value || (signature !== undefined && signature !== value))
      throw new Error("tmux server restarted; this generation has ended");
    signature = value;
  };
  const observe = async () => {
    const text = await call(["list-panes", "-a", "-F", FORMAT]);
    const foregrounds = await run(tmuxHostArgv(profile, TMUX_PS)).then(
      tmuxForegrounds,
      () => new Map(),
    );
    const clients = await call([
      "list-clients",
      "-F",
      "#{client_pid}\t#{session_id}",
    ]).then(
      (text) =>
        text.split("\n").flatMap((line) => {
          const match = /^(\d+)(?:\t|\\011)(\$\d+)$/.exec(line);
          return match ? [{ pid: Number(match[1]), room: match[2] }] : [];
        }),
      () => [],
    );
    if (Buffer.byteLength(text) > MAX_BYTES)
      throw new Error("tmux listing incomplete: byte limit");
    const lines = text.trimEnd().split("\n");
    if (lines.length > MAX_PANES)
      throw new Error("tmux listing incomplete: pane limit");
    const workspaces = new Map<string, RuntimeRow>(),
      tabs = new Map<string, RuntimeRow>(),
      panes: RuntimeRow[] = [];
    for (const line of lines) {
      const decoded = line.replace(/\\(\\|[0-7]{3})/g, (_, value: string) =>
        value === "\\" ? "\\" : String.fromCharCode(Number.parseInt(value, 8)),
      );
      const fields = decoded.split(SEP);
      if (fields.length !== FIELDS.length)
        throw new Error("tmux listing incomplete: unsupported field encoding");
      const [
        room,
        name,
        tab,
        tabName,
        id,
        pid,
        command,
        cwd,
        width,
        height,
        state,
        serverPid,
        started,
        socket,
        version,
        tty,
      ] = fields as string[];
      if (
        !/^\$\d+$/.test(room!) ||
        !/^@\d+$/.test(tab!) ||
        !/^%\d+$/.test(id!) ||
        !/^\d+$/.test(pid!) ||
        !/^\d+$/.test(serverPid!) ||
        !/^\d+$/.test(started!)
      )
        throw new Error("tmux listing has no stable identity");
      check(JSON.stringify([serverPid, started, socket]));
      const instance = createHash("sha256")
        .update(signature!)
        .digest("hex")
        .slice(0, 24);
      const paneId = `tmux:${instance}:${id}`;
      const foreground = foregrounds.get(tty!.replace(/^\/dev\//, ""));
      const verifiedForeground =
        foreground && basename(foreground.program) === basename(command!);
      const occupant = JSON.stringify([
        instance,
        id,
        foreground?.pid ?? null,
        foreground?.started ?? null,
        command,
      ]);
      const program = basename(command!);
      const harness = HARNESS_REGISTRY.find((entry) =>
        [
          entry.id,
          entry.probe.binary,
          ...(entry.probe.aliases ?? []),
          ...entry.aliases,
        ].includes(program),
      );
      const status = verifiedForeground ? tmuxState(state!) : "unknown";
      workspaces.set(room!, {
        workspace_id: room,
        label: name,
        rename_refusal: "Watching only",
        close_refusal: "Watching only",
      });
      tabs.set(tab!, {
        tab_id: tab,
        workspace_id: room,
        label: tabName,
        active_pane_id: paneId,
      });
      panes.push({
        pane_id: paneId,
        terminal_id: paneId,
        workspace_id: room,
        tab_id: tab,
        label: command,
        runtime: "tmux",
        cwd,
        width: Number(width),
        height: Number(height),
        occupant_id: occupant,
        ...(verifiedForeground
          ? { screen_resource: { pane: paneId, occupant } }
          : {}),
        foreground_verified: Boolean(verifiedForeground),
        native_pane_id: id,
        runtime_version: version,
        foreground_pid: foreground?.pid,
        foreground_name: foreground?.program,
        nested_clients: clients
          .filter((client) => client.room === room)
          .map((client) => client.pid),
        agent: harness?.id ?? "",
        agent_status: status,
        reported_state: status,
        state_reason: !verifiedForeground
          ? "The tmux foreground process is unconfirmed"
          : status === "unknown"
            ? "This tmux server has no current OSC 7501 report for this occupant"
            : "tmux OSC 7501",
      });
    }
    if (!context.isCurrent() || stopped)
      throw new Error("tmux generation retired");
    return {
      workspaces: [...workspaces.values()],
      tabs: [...tabs.values()],
      panes,
    };
  };
  let nativeListing: Awaited<ReturnType<typeof observe>>;
  const source = tmuxAdapter.open({
    list: async () => {
      nativeListing = await observe();
      return {
        epoch: signature!,
        complete: true,
        rows: nativeListing.panes.map((payload) => ({ kind: "pane", payload })),
      };
    },
  });
  const refresh = () =>
    (listing ??= source
      .list({ limit: MAX_PANES })
      .then(() => nativeListing)
      .finally(() => {
        listing = undefined;
      }));
  const terminal = async (paneId: string) => {
    const pane = (await refresh()).panes.find(
      (pane) => pane.pane_id === paneId,
    );
    if (!pane) throw new Error("tmux pane ended");
    return pane;
  };
  const operations: RuntimeOperations & DeskRuntimeReader = {
    readDesks: async () => {
      const { workspaces, tabs, panes } = await refresh();
      return {
        complete: true,
        topology: [
          { workspaces },
          { tabs },
          { panes },
          { agents: panes.filter((pane) => pane.agent) },
        ] as const,
        desks: panes.map(
          (pane): RuntimeDesk => ({
            id: pane.pane_id as string,
            label: pane.label as string,
            room: pane.workspace_id as string,
            occupant: {
              id: pane.occupant_id as string,
              program: pane.label as string,
              ...(pane.agent ? { harness: pane.agent as string } : {}),
            },
            status: agentStatus(pane.agent_status),
            state_reason: pane.state_reason as string,
            abilities: pane.foreground_verified ? ["screen"] : [],
            resources: {
              terminal: { id: pane.terminal_id as string },
              ...(pane.foreground_verified
                ? {
                    screen: {
                      id: pane.pane_id as string,
                      occupant: pane.occupant_id as string,
                    },
                  }
                : {}),
            },
          }),
        ),
      };
    },
    listWorkspaces: async () => ({ workspaces: (await refresh()).workspaces }),
    getWorkspace: async ({ workspace_id }) => ({
      workspace: (await refresh()).workspaces.find(
        (room) => room.workspace_id === workspace_id,
      ),
    }),
    listTabs: async () => ({ tabs: (await refresh()).tabs }),
    listTerminals: async () => ({ panes: (await refresh()).panes }),
    getTerminal: async ({ pane_id }) => ({ pane: await terminal(pane_id) }),
    listAgents: async () => ({
      agents: (await refresh()).panes.filter((pane) => pane.agent),
    }),
    getAgent: async ({ target }) => ({ agent: await terminal(target) }),
    readTerminal: async ({ pane_id }) => {
      const pane = await terminal(pane_id);
      return runtime.readScreen(pane_id, pane.occupant_id as string);
    },
    terminalLayout: async () => ({}),
  };
  const schedule = () => {
    if (stopped || !context.isCurrent()) return;
    timer = scheduler.schedule(() => {
      timer = undefined;
      void refresh().then(
        () => {
          if (!stopped && context.isCurrent()) {
            args.changed();
            schedule();
          }
        },
        (error) => {
          if (!stopped && context.isCurrent()) {
            context.reportError(error, { reconnecting: true });
            args.failed(error);
          }
        },
      );
    }, 2000);
  };
  const runtime: TmuxRuntime = {
    identity: connectionIdentityForProfile(profile),
    operations,
    startTransport: async () => {
      await refresh();
    },
    startBackground: async () => {
      if (!args.run && !stopped && context.isCurrent()) {
        watcher = watchTmux(
          tmuxArgv(profile, [
            "-C",
            "attach-session",
            "-f",
            "read-only,ignore-size,no-output",
          ]),
          scheduler,
          () => {
            if (!stopped && context.isCurrent()) args.changed();
          },
        );
        await watcher.ready;
      }
      schedule();
    },
    probe: async () => {
      await refresh();
    },
    stop: async () => {
      stopped = true;
      timer?.cancel();
      watcher?.stop();
      controller.abort();
    },
    async processConversation(paneId, harness) {
      const before = await terminal(paneId);
      if (!before.foreground_verified)
        return {
          state: "unknown",
          reason: "The tmux foreground process is unconfirmed",
        };
      const claim = await readProcessClaim(
        async () => ({
          processes: [
            {
              pid: before.foreground_pid,
              name: basename(String(before.foreground_name)),
              argv: [String(before.foreground_name)],
            },
          ],
        }),
        files,
        harness,
      );
      if (
        (await terminal(paneId)).occupant_id !== before.occupant_id ||
        !context.isCurrent()
      )
        return {
          state: "unknown",
          reason: "The tmux occupant changed during identity reading",
        };
      return claim;
    },
    async readScreen(paneId, occupant) {
      const pane = await terminal(paneId);
      if (!pane.foreground_verified)
        throw new Error(
          "The current tmux foreground process cannot be verified; screen reading is unavailable",
        );
      if (pane.occupant_id !== occupant)
        throw new Error("tmux occupant changed");
      // capture-pane -p is a command client, never a terminal viewer: no seat,
      // client size, buffer write or input. It cannot resize another viewer.
      const text = await call([
        "capture-pane",
        "-p",
        "-t",
        pane.native_pane_id as string,
        "-S",
        "-200",
        "-E",
        "-",
      ]);
      if (
        (await terminal(paneId)).occupant_id !== occupant ||
        !context.isCurrent()
      )
        throw new Error("tmux occupant changed during read");
      return {
        text: text
          .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
          .slice(0, 256 * 1024),
      };
    },
  };
  return runtime;
}
