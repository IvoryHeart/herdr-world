import { expect, test } from "bun:test";
import { SourcesService } from "./service";
import { CheckoutResolver } from "./links";
import { GITHUB_SIGNED_OUT, type RunProcess } from "./github";

function fixture(random = () => 1) {
  let now = 1_000;
  let calls = 0;
  let locked = true;
  let missing = false;
  let network = false;
  const run: RunProcess = async (argv) => {
    if (argv[1] === "auth") {
      calls++;
      if (network) throw new Error("connection timed out");
      return {
        code: missing ? 127 : locked ? 1 : 0,
        stdout: "",
        stderr: "error reading token from keyring",
      };
    }
    return {
      code: 0,
      stdout: JSON.stringify({
        data: {
          authored: { nodes: [] },
          reviewing: { nodes: [] },
          assigned: { nodes: [] },
          merged: { nodes: [], pageInfo: { hasNextPage: false } },
          issues: {
            issueCount: 0,
            nodes: [],
            pageInfo: { hasNextPage: false },
          },
        },
      }),
      stderr: "",
    };
  };
  const service = new SourcesService({
    settings: { jira: { enabled: false } },
    persistSettings: async () => {},
    secrets: { read: () => ({}), write: () => {} },
    run,
    topology: async () => [],
    resolver: new CheckoutResolver(run, () => ({ kind: "local" })),
    now: () => now,
    random,
  });
  return {
    service,
    calls: () => calls,
    advance: (ms: number) => {
      now += ms;
    },
    unlock: () => {
      locked = false;
    },
    lock: () => {
      locked = true;
    },
    fail: (mode: "missing" | "network") => {
      missing = mode === "missing";
      network = mode === "network";
    },
  };
}

test("unreadable gh login backs off through the cap without more credential reads", async () => {
  const fx = fixture();
  try {
    await fx.service.snapshot();
    let expectedCalls = 1;
    for (const delay of [60_000, 120_000, 240_000, 300_000, 300_000]) {
      fx.advance(delay - 1);
      const snapshot = await fx.service.snapshot();
      expect(snapshot.sources[0]).toMatchObject({
        state: "not_connected",
        detail: GITHUB_SIGNED_OUT,
      });
      expect(fx.calls()).toBe(expectedCalls);
      fx.advance(1);
      await fx.service.snapshot();
      expect(fx.calls()).toBe(++expectedCalls);
    }
  } finally {
    fx.service.close();
  }
});

test("Refresh Sources bypasses authentication wait immediately and success resets it", async () => {
  const fx = fixture();
  try {
    await fx.service.snapshot();
    await fx.service.snapshot(true);
    expect(fx.calls()).toBe(2);
    fx.advance(60_000);
    await fx.service.snapshot();
    expect(fx.calls()).toBe(3); // Explicit retry reset to the first window.
    fx.unlock();
    const snapshot = await fx.service.snapshot(true);
    expect(fx.calls()).toBe(4);
    expect(snapshot.sources[0]?.state).toBe("connected");
    fx.lock();
    fx.advance(60_000);
    await fx.service.snapshot();
    expect(fx.calls()).toBe(5);
    fx.advance(60_000);
    await fx.service.snapshot();
    expect(fx.calls()).toBe(6); // Success also reset to the first window.
  } finally {
    fx.service.close();
  }
});

test("GitHub authentication jitter admits the lower endpoint", async () => {
  const fx = fixture(() => 0);
  try {
    await fx.service.snapshot();
    fx.advance(29_999);
    await fx.service.snapshot();
    expect(fx.calls()).toBe(1);
    fx.advance(1);
    await fx.service.snapshot();
    expect(fx.calls()).toBe(2);
  } finally {
    fx.service.close();
  }
});

for (const mode of ["missing", "network"] as const)
  test(`GitHub ${mode} failures keep normal refresh admission`, async () => {
    const fx = fixture();
    fx.fail(mode);
    try {
      await fx.service.snapshot();
      await fx.service.snapshot(true);
      expect(fx.calls()).toBe(1);
      fx.advance(5_000);
      await fx.service.snapshot(true);
      expect(fx.calls()).toBe(2);
      fx.advance(59_999);
      await fx.service.snapshot();
      expect(fx.calls()).toBe(2);
      fx.advance(1);
      await fx.service.snapshot();
      expect(fx.calls()).toBe(3);
    } finally {
      fx.service.close();
    }
  });
