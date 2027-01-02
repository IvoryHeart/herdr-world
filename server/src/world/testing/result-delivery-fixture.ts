import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { productionAnswerFixture } from "./answer-delivery-fixture";
import { createResultDelivery } from "../result-delivery";
import { createAskRecipients } from "../ask-recipient";
import { askSessionFingerprint } from "../world-cli-actor";
import { coreWorld } from "../../herdr-core/testing/core-world";
import { coreCallerSource } from "../../herdr-core/ask-caller";
import type { CliActor } from "../world-ledger";
import type { WorldSnapshotResult } from "../snapshot";

/** Fresh storage and native-runtime fixtures, disposed by each suite's afterEach. */
export function resultDeliveryFixtures() {
  const cleanup: (() => Promise<void>)[] = [];
  async function fixture(
    root?: string,
    runtime: "core" | "tui" = "core",
    kind = "claude",
  ) {
    const folder = root ?? mkdtempSync(join(tmpdir(), "world-results-"));
    if (!root)
      cleanup.push(async () =>
        rmSync(folder, { recursive: true, force: true }),
      );
    const prompts: string[] = [];
    const f = await productionAnswerFixture(folder, {
      prompt: async (text) => {
        prompts.push(text);
      },
    });
    if (runtime === "tui") {
      f.info.agent = kind;
      f.info.agent_session.agent = kind;
    }
    let online = true;
    let closed = false;
    const world = runtime === "core" ? await coreWorld() : null;
    if (world) {
      cleanup.push(world.dispose);
      await world.connect();
    }
    const terminal = world?.fake.create({
      argv: [kind],
      reported: true,
      status: { app: kind, state: "idle" },
      foreground: { pid: 6000, name: kind },
    });
    if (world) await world.synchronize();
    const core = world
      ? coreCallerSource(() => ({
          manager: world.core.manager,
          host: () => ({}),
        }))
      : null;
    const connections = () => ({
      list: () => [{ id: "studio" }],
      readyRuntimeLease: () => (online ? f.lease : null),
    });
    const recipients = createAskRecipients({
      connections,
      core: () => (online ? core : core && { has: core.has, hosts: () => [] }),
      clock: f.clock,
      incarnation: f.storage.incarnation,
    });
    const receiver: CliActor = {
      label: "Receiver",
      verified: true,
      connection_id: "studio",
      connection_generation: 1,
      pane_id: f.info.pane_id,
      terminal_id: f.info.terminal_id,
      agent_session_fingerprint: askSessionFingerprint(f.info.agent_session),
    };
    if (world && terminal) {
      const host = core!.hosts()[0]!;
      Object.assign(receiver, {
        connection_id: host.connection_id,
        connection_generation: host.generation,
        pane_id: terminal,
        terminal_id: terminal,
        agent_session_fingerprint: host.occupant(terminal)!.fingerprint,
      });
    }
    const sender: CliActor = {
      ...receiver,
      label: "Worker",
      pane_id: "w1:p2",
      terminal_id: "term-worker",
    };
    const snapshot = (): WorldSnapshotResult => ({
      revision: 1,
      observed_at: 1000,
      connections: [
        {
          connection_id: receiver.connection_id!,
          runtime: runtime === "core" ? "herdr-core" : undefined,
          actionable: true,
          stale: false,
          generation: receiver.connection_generation!,
          snapshot_generation: receiver.connection_generation!,
          snapshot: {
            panes: [
              {
                ...f.info,
                pane_id: receiver.pane_id,
                terminal_id: receiver.terminal_id,
                agent_id: "g-parent",
                core_occupant_fingerprint: receiver.agent_session_fingerprint,
              },
            ],
            agents: [],
            tabs: [],
            workspaces: [],
          },
        },
      ] as unknown as WorldSnapshotResult["connections"],
      agents: [
        {
          agent_id: "g-parent",
          state: closed ? "ended" : "live",
          harness: "claude",
          folder: null,
          name: "Parent",
          conversation: { state: "known", item: "claude/parent" },
          seat: closed
            ? null
            : {
                connection_id: receiver.connection_id!,
                terminal_id: receiver.terminal_id!,
                pane_id: receiver.pane_id,
              },
        },
        {
          agent_id: "g-worker",
          state: "live",
          harness: "claude",
          folder: null,
          name: "Worker",
          conversation: { state: "known", item: "claude/worker" },
          seat: {
            connection_id: sender.connection_id!,
            terminal_id: sender.terminal_id!,
            pane_id: sender.pane_id,
          },
        },
      ],
      relations: [
        {
          key: "spawn",
          a: {
            connection_id: receiver.connection_id!,
            terminal_id: receiver.terminal_id!,
          },
          b: {
            connection_id: sender.connection_id!,
            terminal_id: sender.terminal_id!,
          },
          strength: 1,
          evidence: [
            {
              kind: "spawned",
              sor: "herdr",
              source: "herdr:spawned_by",
              current: true,
              observed_at: 1,
            },
          ],
        },
      ],
    });
    const delivery = createResultDelivery({
      ledger: () => f.storage.ledger,
      outbox: () => f.storage.outbox,
      effects: () => f.storage.effects,
      recipients,
      connections,
      core: () => (online ? core : core && { has: core.has, hosts: () => [] }),
      snapshot: async () => snapshot(),
      clock: f.clock,
      scheduler: { schedule: () => ({ cancel() {} }) },
      incarnation: f.storage.incarnation,
      changed() {},
      log(message) {
        throw new Error(message);
      },
    });
    let stopped = false;
    const stop = async () => {
      if (!stopped) {
        stopped = true;
        await delivery.stop();
        await f.stop();
      }
    };
    cleanup.push(stop);
    const record = async (
      summary = "Finished",
      to?: string,
      actor = sender,
      task = "task-fixture",
    ) =>
      delivery.record(
        {
          id: await f.storage.ledger.nextId("r"),
          at: f.clock.now(),
          actor,
          task,
          summary,
          status: "done",
        },
        to,
        () => {},
      );
    return {
      f,
      world,
      terminal,
      folder,
      delivery,
      receiver,
      sender,
      get prompts() {
        return world
          ? world.fake.deliveredInput.map((row) => String(row.input))
          : prompts;
      },
      record,
      stop,
      offline() {
        online = false;
      },
      closeReceiver() {
        closed = true;
      },
      entry: async (id: string) =>
        (await f.storage.outbox.forRecord(id)).find(
          (row) => row.kind === "wake",
        )!,
    };
  }

  return {
    fixture,
    async dispose() {
      for (const close of cleanup.splice(0).reverse()) await close();
    },
  };
}
