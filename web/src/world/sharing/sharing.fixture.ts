import type {
  RetainedVolume,
  WorldShareContainers,
} from "../../../../shared/shareContainers";
import type { ContainersClient } from "./containersClient";
import type {
  ContainersList,
  CopyInReply,
  SharedContainer,
} from "./containersReply";
import type {
  UpdateApplied,
  UpdateChange,
  UpdatePreview,
  UpdateRequest,
} from "./updateReply";

export const KEY =
  "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExampleExampleExampleExampleExample01 pat@example";

export const running: SharedContainer = {
  engine: "docker",
  id: "abc123",
  name: "herdr-world-share-pair-box",
  shareId: "pair-box",
  access: "shared-account",
  network: "none",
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
  image: {
    engines: [{ engine: "docker", built: true }],
    building: null,
    note: "Building downloads a base image.",
  },
  containers,
  unavailable: [{ engine: "podman", reason: "Podman is not installed." }],
  retained: [],
  omitted: { containers: 0, retained: 0 },
  hardening: ["The container runs as an ordinary user, never as root."],
  harnesses: [
    { id: "claude", support: { state: "supported" } },
    { id: "codex", support: { state: "planned", reason: "No adapter yet." } },
    {
      id: "pi",
      support: {
        state: "not_supported",
        reason: "World knows no command that makes it run one task and exit.",
      },
    },
  ],
});

/** The fixed words as the service sends them in its `list` reply. */
export const wireListing = () => {
  const { hardening, harnesses, image } = listing();
  return { hardening, harnesses, build_note: image.note };
};

/** The inventory World publishes, as `listing` shows it. */
export function publishedInventory(
  containers: SharedContainer[] = [],
  more: {
    retained?: RetainedVolume[];
    building?: WorldShareContainers["building"];
  } = {},
): WorldShareContainers {
  const shown = listing(containers);
  return {
    containers: containers.map(({ shareId, ...container }) => ({
      ...container,
      share_id: shareId,
    })),
    retained: more.retained ?? [],
    omitted: shown.omitted,
    unavailable: shown.unavailable,
    images: shown.image.engines,
    building: more.building ?? null,
  };
}

/**
 * World's replica as the Containers panel reads it: what the service
 * published, changed by `publish` the way a new revision arrives.
 */
export function fakeWorld(initial: WorldShareContainers | undefined) {
  let state: { shareContainers?: WorldShareContainers } = initial
    ? { shareContainers: initial }
    : {};
  const listeners = new Set<() => void>();
  return {
    source: {
      get: () => state,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
    },
    publish(next: WorldShareContainers) {
      state = { shareContainers: next };
      for (const listener of listeners) listener();
    },
  };
}

/** What the service answers when every item was copied. */
export const copiedAll = (
  container: SharedContainer,
  items: CopyInReply["results"][number]["item"][],
): CopyInReply => ({
  container: container.name,
  results: items.map((item) => ({
    item,
    status: "copied",
    destination: `/workspace/${item.kind === "file" ? "shared/" : ""}${item.path.split("/").pop()}`,
  })),
  historyRecorded: true,
});

/** A repository's change as the service previews it. */
export const repositoryChange: UpdateChange = {
  kind: "repository",
  branch: "main",
  ref: "refs/heads/main",
  from: "1111111111111111111111111111111111111111",
  to: "2222222222222222222222222222222222222222",
  commits: 2,
  files: ["src/app.ts", "README.md"],
  filesTotal: 2,
};

/** What the service answers to a preview of something that would change. */
export const readyPreview = (request: UpdateRequest): UpdatePreview => ({
  request,
  status: "ready",
  change: repositoryChange,
  expected: {
    old_commit: "1111111111111111111111111111111111111111",
    new_commit: "2222222222222222222222222222222222222222",
  },
});

/** What the service answers when the update was applied. */
export const appliedUpdate = (request: UpdateRequest): UpdateApplied => ({
  outcome: {
    request,
    status: "done",
    change: repositoryChange,
    destination: "/workspace/app",
  },
  historyRecorded: true,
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
    buildImage: async (engine) => {
      calls.push({ verb: "buildImage", arg: engine });
      return { status: "built", output: [], historyRecorded: true };
    },
    cancelBuild: async () => {
      calls.push({ verb: "cancelBuild" });
    },
    startAgain: async (container) => {
      calls.push({ verb: "startAgain", arg: container.name });
      return { ...container, state: "running" };
    },
    stop: async (container) => {
      calls.push({ verb: "stop", arg: container.name });
    },
    remove: async (container) => {
      calls.push({ verb: "remove", arg: container.name });
    },
    copyIn: async (container, items) => {
      calls.push({ verb: "copyIn", arg: items });
      return copiedAll(container, items);
    },
    previewUpdate: async (_container, request) => {
      calls.push({ verb: "previewUpdate", arg: request });
      return readyPreview(request);
    },
    applyUpdate: async (_container, request, expected) => {
      calls.push({ verb: "applyUpdate", arg: { request, expected } });
      return appliedUpdate(request);
    },
    ...overrides,
  };
  return { client, calls };
}
