import { describe, expect, test } from "bun:test";
import {
  createNetworkListeners,
  offersNetworkSwitch,
} from "./network-listeners";

function setup(offered = true, failing: string[] = []) {
  let addresses = ["192.0.2.20", "198.51.100.7"];
  const open: string[] = [];
  const logs: string[] = [];
  const listeners = createNetworkListeners({
    offered,
    addresses: () => addresses,
    open: (address) => {
      if (failing.includes(address)) throw new Error("address in use");
      open.push(address);
      return {
        stop: () => open.splice(open.indexOf(address), 1),
      };
    },
    log: (message) => logs.push(message),
  });
  return {
    listeners,
    open,
    logs,
    move: (next: string[]) => (addresses = next),
  };
}

describe("network listeners", () => {
  test("on listens on each network address; off stops them all", () => {
    const { listeners, open } = setup();
    expect(listeners.set(true)).toEqual(["192.0.2.20", "198.51.100.7"]);
    expect(open).toEqual(["192.0.2.20", "198.51.100.7"]);
    expect(listeners.set(true)).toEqual(open);
    expect(open).toHaveLength(2);
    expect(listeners.set(false)).toEqual([]);
    expect(open).toEqual([]);
  });

  test("follows a changed address and skips one it cannot bind", () => {
    const { listeners, open, logs, move } = setup(true, ["203.0.113.9"]);
    listeners.set(true);
    move(["192.0.2.20", "203.0.113.9"]);
    expect(listeners.set(true)).toEqual(["192.0.2.20"]);
    expect(open).toEqual(["192.0.2.20"]);
    expect(logs.join("\n")).toContain("203.0.113.9 not started");
    listeners.stop();
    expect(listeners.addresses()).toEqual([]);
  });

  test("a World that does not offer the switch never listens", () => {
    const { listeners, open } = setup(false);
    expect(listeners.set(true)).toEqual([]);
    expect(open).toEqual([]);
  });

  test("only a hand-started World on this computer offers the switch", () => {
    expect(offersNetworkSwitch({ host: "127.0.0.1" })).toBe(true);
    expect(offersNetworkSwitch({ host: "localhost" })).toBe(true);
    expect(
      offersNetworkSwitch({ host: "127.0.0.1", hostConfigured: true }),
    ).toBe(false);
    expect(offersNetworkSwitch({ host: "0.0.0.0" })).toBe(false);
    expect(offersNetworkSwitch({ host: "192.0.2.20" })).toBe(false);
  });
});
