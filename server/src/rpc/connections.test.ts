import { describe, expect, test } from "bun:test";
import { shareHostProfile } from "../features/containers/share-host";
import type { BridgeRpcContext } from "./context";
import { handleConnectionsRpc } from "./connections";

/**
 * connections.* as a browser or the CLI reaches it: a share container's host
 * profile is made only by the containers feature, never by hand.
 */
async function call(method: string, params: Record<string, unknown>) {
  const reached: string[] = [];
  const replies: Record<string, unknown>[] = [];
  const reach = (name: string) => async () => {
    reached.push(name);
    return { ok: true };
  };
  await handleConnectionsRpc({
    id: "1",
    method,
    params,
    ws: {},
    sendReply: (message: Record<string, unknown>) => {
      replies.push(message);
      return true;
    },
    services: {
      connectionManager: {},
      markRpcError: () => undefined,
      connectionProfiles: {
        create: reach("create"),
        update: reach("update"),
        test: reach("test"),
      },
    },
  } as unknown as BridgeRpcContext);
  return { reached, reply: replies[0] };
}

const container = shareHostProfile("docker", "demo", "shared-account");

describe("a shared container's host profile is not made by hand", () => {
  for (const method of [
    "connections.create",
    "connections.update",
    "connections.test",
  ]) {
    test(`${method} refuses a container profile and reaches no profile service`, async () => {
      const result = await call(method, {
        id: container.id,
        profile: container,
      });
      expect(result.reached).toEqual([]);
      expect(result.reply?.error).toMatchObject({
        message: expect.stringContaining("Integrations, Containers"),
      });
    });
  }

  test("a profile of any other type still reaches the profile service", async () => {
    const result = await call("connections.create", {
      profile: { id: "box", type: "ssh" },
    });
    expect(result.reached).toEqual(["create"]);
  });
});
