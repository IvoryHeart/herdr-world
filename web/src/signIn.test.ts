import { expect, test } from "bun:test";
import { reachesOverNetwork } from "./signIn";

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
