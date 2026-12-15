/**
 * The brokers of every run this World has going in shared containers
 * (openspec share-world, D5). A run's broker is opened before the run, over
 * this World's own way into that container, and ends with the run's terminal,
 * the connection generation it was started on, its share, its login or World.
 * A run whose broker can't start isn't started: there is no other way for it
 * to reach its model.
 */
import { randomBytes } from "node:crypto";
import { PAIR_BOX, pairBoxPlainArgv } from "../../containers/share-container";
import type { CoreLaunchProgram } from "../../herdr-core/launch-file";
import type { Scheduler } from "../../service/clock";
import type { SharedRunHarness, SharedRunToken } from "../harness/types";
import type { StartLogin } from "../login/process";
import { SharedRunRefused } from "../run-env";
import { type SharedRunCommand, sharedRunView } from "../shared-run-program";
import type { ShareTarget } from "../target";
import { type RunBroker, type SendModelCall, startRunBroker } from "./broker";

/**
 * Runs one World has going in one container. Each holds one of the eight
 * logins another person's share allows (`login/logins.ts`), so some stay
 * free for World's own reads.
 * @internal exported for its test
 */
export const RUNS_PER_CONTAINER = 4;
/** How often World looks for runs that are over, beside the core's events. */
const CHECK_MS = 30_000;

/** The run's terminal as its core shows it now; null without that core. */
export type RunTerminalState = (
  at: ShareTarget,
  terminal: string,
) => "live" | "over" | null;

type Open = {
  at: ShareTarget;
  /** The relay's process, owned from the moment it is started. */
  relay: { stop(): void } | null;
  broker: RunBroker | null;
  terminal: string | null;
  /** The core has shown the terminal, or a whole check has passed. */
  seen: boolean;
  allowed(): boolean;
  over: boolean;
};

export type OpenRun = {
  /** What the run's terminal in herdr-core runs: the run's viewer. */
  terminal: CoreLaunchProgram;
  /**
   * The run's terminal is there: the relay starts the run itself, in
   * `cwd`, and the broker lives as long as the terminal. Rejects (and ends
   * the access) when the run could not be started.
   */
  started(terminal: string, cwd?: string): Promise<void>;
  /** Nothing started, or nobody knows what did. */
  end(): void;
};

/** @internal */
export const newPlaceholder = (): string =>
  `world-run-${randomBytes(32).toString("hex")}`;

export function createRunBrokers(ports: {
  start: StartLogin;
  send: SendModelCall;
  scheduler: Scheduler;
  terminal: RunTerminalState;
}) {
  const { scheduler } = ports;
  const open = new Set<Open>();
  const processes = new Set<Promise<void>>();
  let check: { cancel(): void } | null = null;
  let stopped = false;

  const close = (run: Open) => {
    run.over = true;
    open.delete(run);
    // Before the broker owns the relay, the run does: nothing outlives it.
    if (run.broker) run.broker.end();
    else run.relay?.stop();
    if (!open.size) {
      check?.cancel();
      check = null;
    }
  };
  /** Ends what is over; `checked` is a whole check after it was started. */
  const look = (run: Open, checked: boolean) => {
    if (!run.terminal) return;
    const state = ports.terminal(run.at, run.terminal);
    if (state === "live") run.seen = true;
    // The core may not have reported a terminal it has only just started.
    if (state === null || !run.allowed() || (state === "over" && run.seen))
      return close(run);
    if (checked) run.seen = true;
  };
  const checkLater = () => {
    check ??= scheduler.schedule(() => {
      check = null;
      for (const run of [...open]) look(run, true);
      if (open.size) checkLater();
    }, CHECK_MS);
  };

  return {
    /** Opens a run's broker, or throws `SharedRunRefused` with the reason. */
    async open(request: {
      at: ShareTarget;
      adapter: SharedRunHarness;
      name: string;
      token(): SharedRunToken | undefined;
      /** Whether the share the container is in still stands. */
      allowed(): boolean;
      /**
       * This World's own way to run one command in the container, under its
       * person's own run account, never the shared one (D16).
       */
      runArgv(argv: readonly string[]): Promise<string[]>;
      /** What the relay starts once the run's terminal is there. */
      program: SharedRunCommand;
    }): Promise<OpenRun> {
      const { at, adapter } = request;
      const going = [...open].filter(
        (run) => run.at.connection_id === at.connection_id,
      );
      if (going.length >= RUNS_PER_CONTAINER)
        throw new SharedRunRefused(
          `This World already has ${RUNS_PER_CONTAINER} runs going in this container; wait for one to finish.`,
        );
      const run: Open = {
        at,
        relay: null,
        broker: null,
        terminal: null,
        seen: false,
        over: false,
        allowed: request.allowed,
      };
      open.add(run);
      try {
        if (stopped) throw new Error("World is stopping");
        const argv = await request.runArgv(
          pairBoxPlainArgv(PAIR_BOX.modelRelay),
        );
        if (stopped) throw new Error("World is stopping");
        const relay = ports.start(argv);
        run.relay = relay;
        const gone = relay.gone.finally(() => processes.delete(gone));
        processes.add(gone);
        if (run.over) throw new Error("the run ended while it started");
        const broker = await startRunBroker({
          access: adapter.model,
          token: request.token,
          allowed: () => !run.over && request.allowed(),
          relay,
          send: ports.send,
          scheduler,
          newPlaceholder,
        });
        run.broker = broker;
        if (run.over) broker.end();
        void broker.ended.then(() => close(run));
        const env = adapter.runEnv({
          address: broker.address,
          placeholder: broker.placeholder,
          kind: broker.kind,
        });
        return {
          terminal: sharedRunView(broker.view, request.program.argv),
          async started(terminal, cwd) {
            run.terminal = terminal;
            look(run, false);
            if (run.over) throw new SharedRunRefused("The run's access ended.");
            checkLater();
            try {
              await broker.start({
                argv: request.program.argv,
                env: { ...request.program.env, ...env },
                ...(cwd ? { cwd } : {}),
                stdin: request.program.stdin,
              });
            } catch {
              close(run);
              throw new SharedRunRefused(
                `World couldn't start ${request.name} in this container.`,
              );
            }
          },
          end: () => close(run),
        };
      } catch {
        close(run);
        // A login's error may hold words the container wrote.
        throw new SharedRunRefused(
          `World couldn't open ${request.name}'s way to its model in this container, so the run didn't start.`,
        );
      }
    },
    /** A connection's terminals or its generation changed. */
    changed() {
      for (const run of [...open]) look(run, false);
    },
    /** Ends every run's access; resolves once no process of it is left. */
    async stop() {
      stopped = true;
      for (const run of [...open]) close(run);
      await Promise.all(processes);
    },
  };
}

export type RunBrokers = ReturnType<typeof createRunBrokers>;
