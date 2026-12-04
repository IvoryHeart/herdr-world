import { expect, test } from "bun:test";
import { deskKey } from "../../../../shared/deskState";
import type { FeatureKernel } from "../contract";
import { testFeatureKernel } from "../../testing/features";
import { handleDeskRpc } from "./rpc";

/** A host manager owning `id`, ready at `host.generation` unless offline. */
const manager = (id: string, host: { generation: number; ready: boolean }) =>
  ({
    has: (connection: string) => connection === id,
    readyRuntimeLease: (connection: string) => {
      if (connection !== id)
        throw new Error(`unknown connection: ${connection}`);
      return host.ready
        ? {
            generation: host.generation,
            isCurrent: () => host.ready,
            runtime: {},
          }
        : null;
    },
  }) as unknown;

const identity = {
  connection_id: "core-alpha",
  connection_generation: 1,
  terminal_id: "terminal-a",
  agent_session_fingerprint: null,
};
const read = (status: string) => [
  {
    pane_id: "p-a",
    terminal_id: "terminal-a",
    agent: "claude",
    agent_status: status,
    core_occupant_fingerprint: "occupant-a",
  },
];

function fixture() {
  const host = { generation: 1, ready: true };
  const tui = { generation: 1, ready: true };
  const { desk } = testFeatureKernel({
    connections: () =>
      manager("tui-beta", tui) as ReturnType<FeatureKernel["connections"]>,
    core: () =>
      manager("core-alpha", host) as ReturnType<FeatureKernel["core"]>,
  });
  // World's reads saw the core agent work, then finish, at generation 1.
  desk.finishes.observe("core-alpha", 1, read("working"), 10);
  desk.finishes.observe("core-alpha", 1, read("idle"), 20);
  const stop = desk.finishes.finish(deskKey(identity))!.stop;
  return { desk, host, stop };
}

test("a seen finish review is admitted only while its host is ready at the identity's generation", () => {
  const { desk, host, stop } = fixture();
  // Offline since World's last read: refused, and nothing is marked.
  host.ready = false;
  expect(desk.reviewFinish(identity, stop, true)).toBe(false);
  // Reconnected as generation 2 before any read at it: still refused.
  host.ready = true;
  host.generation = 2;
  expect(desk.reviewFinish(identity, stop, true)).toBe(false);
  expect(desk.finishes.finish(deskKey(identity))!.reviewed).toBe(false);
  // Positive control: the same request while the host is current saves it.
  host.generation = 1;
  expect(desk.reviewFinish(identity, stop, true)).toBe(true);
  expect(desk.finishes.finish(deskKey(identity))!.reviewed).toBe(true);
});

test("the Desk RPC refuses a seen review once its host's generation changed", async () => {
  const { desk, host, stop } = fixture();
  host.generation = 2;
  const replies: unknown[] = [];
  const errors: string[] = [];
  const call = () =>
    handleDeskRpc(
      {
        id: 1,
        method: "world.desk.review",
        params: { ...identity, stop_id: stop, reviewed: true },
        sendReply: (reply: unknown) => replies.push(reply),
        sendError: (code: string) => errors.push(code),
      } as unknown as Parameters<typeof handleDeskRpc>[0],
      {
        worldDesk: desk.service.registry,
        publishDeskChanged: desk.service.publish,
        deskWatches: desk.watches,
        connectionManager: undefined as never,
        reviewFinish: desk.reviewFinish,
      } as Parameters<typeof handleDeskRpc>[1],
    );
  await call();
  expect(errors).toEqual(["world-desk-error"]);
  expect(desk.finishes.finish(deskKey(identity))!.reviewed).toBe(false);
  host.generation = 1;
  await call();
  expect(replies).toHaveLength(1);
  expect(desk.finishes.finish(deskKey(identity))!.reviewed).toBe(true);
});
