import { expect, test } from "bun:test";
import {
  buildRunCommand,
  type ShareRunSpec,
} from "../server/src/containers/run-spec";
import {
  CONTAINER_LIMIT_BOUNDS as SERVICE_BOUNDS,
  SHARE_ID as SERVICE_SHARE_ID,
} from "../server/src/features/containers/verbs";
import {
  CONTAINER_LIMIT_BOUNDS,
  isLoginKey,
  loginKeyLines,
  MAX_SHARE_LOGINS,
  SHARE_ID,
} from "./containerShare";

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
  users: { access: "shared-account", user: "pair" },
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

test("the dialog's rules are the service's rules", () => {
  expect(CONTAINER_LIMIT_BOUNDS).toEqual(SERVICE_BOUNDS);
  expect(SHARE_ID.source).toBe(SERVICE_SHARE_ID.source);
  for (const key of [
    KEY,
    "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExampleExampleExampleExampleExample01",
    "ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABgQExampleExampleExample pat@example",
    "ssh-ed25519 short",
    `${KEY}\nssh-ed25519 AAAA`,
    "",
  ])
    expect(isLoginKey(key)).toBe(serviceAccepts(key));
  expect(MAX_SHARE_LOGINS).toBe(8);
});

test("a keys box is split into trimmed non-blank lines", () => {
  expect(loginKeyLines(`  ${KEY}  \r\n\n${KEY}\n`)).toEqual([KEY, KEY]);
});
