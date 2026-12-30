import { expect, test } from "bun:test";
import { reachesOverNetwork, turnedOffHere } from "./signIn";

test("only a page on this computer is safe from the network switch", () => {
  for (const host of [
    "localhost",
    "world.localhost",
    "127.0.0.1",
    "[::1]",
    "::1",
  ])
    expect(reachesOverNetwork(host)).toBe(false);
  for (const host of ["192.0.2.20", "world.example", "[2001:db8::1]"])
    expect(reachesOverNetwork(host)).toBe(true);
});

test("a page that turned network connections off shows itself cut off until World is back", () => {
  // Nothing sent: losing World (a restart) is not a turn-off.
  expect(turnedOffHere("no", false)).toBe("no");
  // Sent and still connected (World refused, or a proxy on this computer).
  expect(turnedOffHere("sent", true)).toBe("sent");
  // Sent, then World dropped this page: cut off.
  expect(turnedOffHere("sent", false)).toBe("gone");
  expect(turnedOffHere("gone", false)).toBe("gone");
  // Turned back on from the World computer: this page reconnects.
  expect(turnedOffHere("gone", true)).toBe("no");
});
