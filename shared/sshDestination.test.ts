import { expect, test } from "bun:test";
import { isSshDestination } from "./sshDestination";

test("an OpenSSH alias or user@host, never an option, URL, port or path", () => {
  for (const ok of ["devbox", "dev@devbox.example", "box-1.example", "a_b@c"])
    expect(isSshDestination(ok)).toBe(true);
  for (const bad of [
    "",
    "-oProxyCommand=x",
    "host:22",
    "ssh://host",
    "a@b@c",
    "host name",
    "host/path",
    "@host",
    "user@",
    "x".repeat(321),
    42,
  ])
    expect(isSshDestination(bad)).toBe(false);
});
