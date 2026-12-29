import { describe, expect, test } from "bun:test";
import {
  type HostLifecycle,
  hostAuthority,
  unreachedAuthority,
} from "../../../shared/worldFacts";
import {
  hostConnectionSentence,
  hostConnectionView,
  hostStateLabel,
} from "./hostConnection";

const host = (patch: Partial<HostLifecycle>): HostLifecycle => ({
  state: "ready",
  actionable: true,
  stale: false,
  generation: 2,
  snapshot_generation: 2,
  ...patch,
});

describe("published host connection state (#1869)", () => {
  test("a reconnecting host publishes its next try, reason and Reconnect", () => {
    expect(
      hostAuthority(
        host({
          state: "reconnecting",
          actionable: false,
          retry_at: 5_000,
          error: { message: " ssh tunnel did not create local socket(s) " },
        }),
      ),
    ).toEqual({
      state: "reconnecting",
      retry_at: 5_000,
      reason: "ssh tunnel did not create local socket(s)",
      reconnect: true,
    });
  });

  test("a host in error publishes its reason without a retry time", () => {
    expect(
      hostAuthority(
        host({
          state: "error",
          actionable: false,
          retry_at: 5_000,
          error: { message: "Permission denied (publickey)" },
        }),
      ),
    ).toEqual({
      state: "offline-stale",
      reason: "Permission denied (publickey)",
      reconnect: true,
    });
  });

  test("a connected host World could not read says why (#1919)", () => {
    expect(
      hostAuthority(
        host({ stale: true, snapshot_error: "event subscription closed" }),
      ),
    ).toEqual({
      state: "offline-stale",
      reason: "World could not read it: event subscription closed",
      reconnect: true,
    });
  });

  test("a ready host publishes actions and no connection fields", () => {
    const authority = hostAuthority(host({}));
    expect(authority.state).toBe("ready");
    expect(authority.reconnect).toBeUndefined();
    expect(authority.retry_at).toBeUndefined();
    expect(authority.actions?.agent?.length).toBeGreaterThan(0);
  });

  test("a browser that cannot reach World offers no Reconnect", () => {
    expect(unreachedAuthority("reconnecting")).toEqual({
      state: "reconnecting",
    });
    expect(unreachedAuthority("ready")).toEqual({ state: "offline-stale" });
  });
});

describe("one treatment for every view", () => {
  test("connected shows nothing", () => {
    expect(hostConnectionView("buildbox", undefined, 0)).toBeNull();
    expect(hostConnectionView("buildbox", hostAuthority(host({})), 0)).toBe(
      null,
    );
  });

  test("reconnecting with a later try names the time and the last error", () => {
    const view = hostConnectionView(
      "buildbox",
      {
        state: "reconnecting",
        retry_at: 60_000,
        reason: "Connection timed out",
        reconnect: true,
      },
      1_000,
    );
    expect(view).toMatchObject({
      state: "reconnecting",
      title: "Reconnecting…",
      reconnect: true,
      tryingNow: false,
    });
    expect(view!.detail).toMatch(
      /^Next try at .+\. Last error: Connection timed out\.$/,
    );
    // One-line notices (host list, navigator, Town, Board) keep the next try.
    expect(view!.short).toMatch(/^Next try at .+\.$/);
    expect(
      hostConnectionSentence(
        "buildbox",
        { state: "reconnecting", retry_at: 60_000, reconnect: true },
        1_000,
      ),
    ).toMatch(
      /^buildbox is reconnecting\. Next try at .+\. Select the host and choose Reconnect to try now\.$/,
    );
  });

  test("reconnecting with the try due says it is trying now, without the hint", () => {
    const authority = {
      state: "reconnecting" as const,
      retry_at: 1_000,
      reconnect: true as const,
    };
    expect(hostConnectionView("buildbox", authority, 1_000)).toEqual({
      state: "reconnecting",
      title: "Reconnecting…",
      detail: "Trying now.",
      short: "Trying now.",
      reconnect: true,
      tryingNow: true,
    });
    expect(hostConnectionSentence("buildbox", authority, 1_000)).toBe(
      "buildbox is reconnecting. Trying now.",
    );
  });

  test("down names the host and the reason, or that the view is its last state", () => {
    expect(
      hostConnectionView(
        "buildbox",
        {
          state: "offline-stale",
          reason: "Host key changed!",
          reconnect: true,
        },
        0,
      ),
    ).toEqual({
      state: "down",
      title: "Can't reach buildbox",
      detail: "Host key changed!",
      short: "",
      reconnect: true,
      tryingNow: false,
    });
    expect(
      hostConnectionSentence("buildbox", { state: "offline-stale" }, 0),
    ).toBe("Can't reach buildbox. World shows what it last saw there.");
  });

  test("the state word is the same everywhere", () => {
    expect(hostStateLabel("reconnecting")).toBe("Reconnecting");
    expect(hostStateLabel("offline-stale")).toBe("Offline · stale");
  });
});
