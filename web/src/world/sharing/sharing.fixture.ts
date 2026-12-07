import type { ContainersClient } from "./containersClient";
import type { ContainersList, SharedContainer } from "./containersReply";

export const KEY =
  "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExampleExampleExampleExampleExample01 pat@example";

export const running: SharedContainer = {
  engine: "docker",
  id: "abc123",
  name: "herdr-world-share-pair-box",
  shareId: "pair-box",
  access: "shared-account",
  image: "registry.example/pair-box:1",
  state: "running",
  status: "Up 2 hours",
};

export const stopped: SharedContainer = {
  ...running,
  id: "def456",
  name: "herdr-world-share-old-box",
  shareId: "old-box",
  state: "stopped",
  status: "Exited (0) 3 days ago",
};

export const listing = (
  containers: SharedContainer[] = [],
): ContainersList => ({
  containers,
  unavailable: [{ engine: "podman", reason: "Podman is not installed." }],
  hardening: ["The container runs as an ordinary user, never as root."],
  harnesses: [
    { id: "claude", support: { state: "supported" } },
    { id: "codex", support: { state: "planned", reason: "No adapter yet." } },
  ],
});

/** A client that records each call and answers from `overrides`. */
export function fakeClient(overrides: Partial<ContainersClient> = {}) {
  const calls: { verb: string; arg?: unknown }[] = [];
  const client: ContainersClient = {
    list: async () => {
      calls.push({ verb: "list" });
      return listing([running]);
    },
    start: async (share) => {
      calls.push({ verb: "start", arg: share });
      return running;
    },
    stop: async (container) => {
      calls.push({ verb: "stop", arg: container.name });
    },
    remove: async (container) => {
      calls.push({ verb: "remove", arg: container.name });
    },
    ...overrides,
  };
  return { client, calls };
}
