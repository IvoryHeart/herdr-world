import { expect, test } from "bun:test";
import type { CoreHost } from "../../herdr-core/host";
import { shareTaskHosts } from "./hosts";

const host = (runInput: boolean): CoreHost => ({
  windows: false,
  run: async () => ({ code: 0, stdout: "" }),
  ...(runInput ? { runInput: async () => ({ code: 0, stdout: "" }) } : {}),
});

test("only a shared container's own current generation and host are used", () => {
  let current = true;
  const hosts = shareTaskHosts(() => ({
    sharedHost: (id) => id === "box",
    host: (id) => (id === "box" || id === "laptop" ? host(true) : null),
    manager: {
      readyRuntimeLease: () => ({ generation: 4, isCurrent: () => current }),
    },
  }));
  expect(hosts.shared("box")).toBe(true);
  expect(hosts.generation("box")).toBe(4);
  expect(hosts.host("box")).not.toBeNull();
  expect(hosts.generation("laptop")).toBeNull();
  expect(hosts.host("laptop")).toBeNull();
  current = false;
  expect(hosts.generation("box")).toBeNull();
});

test("a host that cannot take input, or no core at all, is unreachable", () => {
  expect(
    shareTaskHosts(() => ({
      sharedHost: () => true,
      host: () => host(false),
      manager: { readyRuntimeLease: () => null },
    })).host("box"),
  ).toBeNull();
  expect(shareTaskHosts(() => null).shared("box")).toBe(false);
});
