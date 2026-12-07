import { expect, test } from "bun:test";
import {
  buildRunCommand,
  type ShareRunSpec,
} from "../server/src/containers/run-spec";
import { isLoginKey, loginKeyLines } from "./containerShare";

const KEY =
  "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExampleExampleExampleExampleExample01 pat@example";

const spec = (logins: string[]): ShareRunSpec => ({
  engine: "docker",
  name: "herdr-share-0001",
  image: "registry.example/pair-box:1",
  hostname: "pair-box",
  shareId: "share-0001",
  workdir: "/workspace",
  mounts: [
    {
      kind: "volume",
      volume: "share-0001",
      target: "/workspace",
      writable: true,
    },
  ],
  network: { mode: "none" },
  users: { access: "shared-account", user: "box" },
  limits: { memoryMb: 2048, cpus: 2, pids: 512 },
  logins,
});

const serviceAccepts = (key: string) => {
  try {
    buildRunCommand(spec([key]), { homeDir: "/home/example" });
    return true;
  } catch {
    return false;
  }
};

test("a key the dialog accepts is one the run command accepts", () => {
  for (const key of [
    KEY,
    "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExampleExampleExampleExampleExample01",
    "ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABgQExampleExampleExample pat@example",
    "ssh-ed25519 short",
    `${KEY}\nssh-ed25519 AAAA`,
    "",
  ])
    expect(isLoginKey(key)).toBe(serviceAccepts(key));
});

test("a keys box is split into trimmed non-blank lines", () => {
  expect(loginKeyLines(`  ${KEY}  \r\n\n${KEY}\n`)).toEqual([KEY, KEY]);
});
