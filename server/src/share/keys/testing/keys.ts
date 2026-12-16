/**
 * A stand-in for World's own SSH key and agent: a public key with no private
 * half and a socket path nothing listens on, so no test reaches a real agent.
 */
import { LOGIN_KEY } from "../../testing/keys";
import type { WorldKeys } from "../world-keys";

/** The login options a route carries with `fakeWorldKeys` in a folder. */
export const fakeLoginOptions = (folder: string): string[] => [
  "IdentityAgent=/run/synthetic/world-agent.sock",
  `IdentityFile=${folder}/world_key.pub`,
  "IdentitiesOnly=yes",
  "PreferredAuthentications=publickey",
];

export function fakeWorldKeys(key: string = LOGIN_KEY): WorldKeys & {
  stopped: boolean;
} {
  const keys = {
    stopped: false,
    publicKey: async () => key,
    agentSocket: async () => "/run/synthetic/world-agent.sock",
    stop: async () => {
      keys.stopped = true;
    },
  };
  return keys;
}

/** A World that can make no login key here, as on Windows: it joins without one. */
export function noWorldKeys(): WorldKeys {
  const refuse = async (): Promise<never> => {
    throw new Error("World makes no login key on this computer.");
  };
  return { publicKey: refuse, agentSocket: refuse, stop: async () => {} };
}
