/**
 * The two public keys of a share container's login (openspec share-world,
 * D11 and D14): the container's SSH host key, which a World pins before it
 * logs in, and a person's login key, which the container's sshd accepts.
 * Both are public; World never sees, stores or sends a private key.
 *
 * A login key is added to a running container through its engine, in the key
 * file on the container's in-memory `/run`, which only its root may change,
 * so one login can't let another in. The key is standard input of a fixed script, never part of it, and its line
 * ends in a word naming the share, so taking it out again never touches a
 * key the container started with. Stopping the container forgets it.
 */
import type { ContainerEngineId } from "../../../shared/containerEngine";
import { isShareUid } from "../../../shared/shareGrants";
import type { BoundedRunOptions, BoundedRunResult } from "./bounded-run";
import { callEngine, type EngineCallOutcome } from "./engine-call";
import type { EngineRun } from "./engines";
import {
  PAIR_BOX,
  pairBoxPlainArgv,
  shareHostKeyArgv,
  shareRootArgv,
} from "./share-container";

const TIMEOUT_MS = 10_000;

/** The one container a key belongs to. */
type KeyTarget = { engine: ContainerEngineId; shareId: string };

/** Asks the container's engine for its host key: what it printed, unparsed. */
export const readShareHostKey = (
  run: EngineRun,
  { engine, shareId }: KeyTarget,
): Promise<EngineCallOutcome> =>
  callEngine(run, shareHostKeyArgv(engine, shareId), TIMEOUT_MS);

/** The key file changes one at a time, and only where `pair-box-login` made it. */
const CHANGE_KEYS = [
  "set -eu",
  "umask 077",
  `f='${PAIR_BOX.loginKeys}'`,
  '[ -f "$f" ]',
  '[ ! -L "$f" ]',
  'exec 9>>"$f.lock"',
  "flock -x -w 5 9",
  "IFS= read -r line",
  '[ -n "$line" ]',
];
/** @internal Adds the line on standard input once. */
export const ADD_LOGIN_SCRIPT = [
  ...CHANGE_KEYS,
  'grep -qxF -e "$line" "$f" || printf "%s\\n" "$line" >>"$f"',
].join("\n");
/** @internal Takes out every line ending in the word on standard input (plain letters, digits and dashes). */
export const REMOVE_LOGIN_SCRIPT = [
  ...CHANGE_KEYS,
  'grep -v -e " $line$" "$f" >"$f.next" || [ "$?" = 1 ]',
  // sshd reads it as `box`.
  'chmod 0644 "$f.next"',
  'mv -f "$f.next" "$f"',
].join("\n");

/** @internal The last word of the line the sharer's own World key has in its container. */
export const WORLD_LOGIN_WORD = "herdr-world-own";

/**
 * @internal Puts the line on standard input in place of World's own key
 * line: the key an earlier start of World made, whose private half is gone,
 * leaves as the new one comes in.
 */
export const SET_WORLD_LOGIN_SCRIPT = [
  ...CHANGE_KEYS,
  `{ grep -v -e " ${WORLD_LOGIN_WORD}$" "$f" || [ "$?" = 1 ]; printf "%s\\n" "$line"; } >"$f.next"`,
  'chmod 0644 "$f.next"',
  'mv -f "$f.next" "$f"',
].join("\n");

/** @internal The last word of the line a share's login key has in the container. */
export function shareLoginWord(uid: string): string {
  if (!isShareUid(uid)) throw new Error("invalid share identity");
  return `herdr-world-${uid}`;
}

/** Runs one command with standard input, its output capped. */
export type KeyRun = (
  argv: readonly string[],
  options: BoundedRunOptions,
) => Promise<BoundedRunResult>;

const changeKeys = async (
  run: KeyRun,
  { engine, shareId, containerId }: KeyTarget & { containerId?: string },
  script: string,
  line: string,
): Promise<boolean> => {
  const outcome = await callEngine(
    (argv, timeoutMs) => run(argv, { timeoutMs, input: `${line}\n` }),
    shareRootArgv(
      engine,
      shareId,
      pairBoxPlainArgv(["/bin/sh", "-c", script]),
      true,
      containerId,
    ),
    TIMEOUT_MS,
  );
  return outcome.kind === "ok";
};

/** Lets `key` log in to the running container; false when it couldn't. */
export const addShareLogin = (
  run: KeyRun,
  at: KeyTarget,
  uid: string,
  key: string,
): Promise<boolean> =>
  changeKeys(run, at, ADD_LOGIN_SCRIPT, `${key} ${shareLoginWord(uid)}`);

/** Takes every key of that share out again; false when it couldn't. */
export const removeShareLogin = (
  run: KeyRun,
  at: KeyTarget,
  uid: string,
): Promise<boolean> =>
  changeKeys(run, at, REMOVE_LOGIN_SCRIPT, shareLoginWord(uid));

/**
 * Lets this World's own key into its own running container, that very one
 * by its engine id, in place of the key an earlier start of World made;
 * false when it couldn't. Never part of the container's definition: the key
 * changes at every start of World, and Start again compares the definition.
 */
export const setWorldLogin = (
  run: KeyRun,
  at: KeyTarget & { containerId?: string },
  key: string,
): Promise<boolean> =>
  changeKeys(run, at, SET_WORLD_LOGIN_SCRIPT, `${key} ${WORLD_LOGIN_WORD}`);
