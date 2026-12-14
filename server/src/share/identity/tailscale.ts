/**
 * Tailscale as the identity of people and their computers (openspec
 * share-world, task 3.2). World runs two read-only commands of the person's
 * own `tailscale` and parses them strictly; it never signs in, changes a
 * setting or handles a key. Missing, stopped, signed out, slow or printing
 * anything unexpected means nobody is verified.
 *
 * Shapes, from Tailscale's source (`cmd/tailscale/cli/whois.go` and
 * `status.go`, `client/tailscale/apitype`, `tailcfg.Node`,
 * `ipn/ipnstate.Status`): `whois --json <ip>` prints `Node` (`StableID`,
 * `Addresses` as prefixes, `Tags` when tagged) and `UserProfile`
 * (`LoginName`), and fails when no node owns the address; `status --json`
 * prints `BackendState`, `Version`, `Self` and, by public key, `Peer`, each
 * with `ID` (the same stable id) and `TailscaleIPs`. Numeric ids are 64-bit
 * and may not survive JSON in JavaScript, so none is read.
 */
import { isIP } from "node:net";
import { parseLogin } from "../../../../shared/shareGrants";
import {
  asRecord,
  callEngine,
  parseJsonObject,
} from "../../containers/engine-call";
import { runBounded } from "../../containers/bounded-run";
import { NODE_ID } from "../../storage/share-store";
import { type CopyProcess, spawnCopyProcess } from "../copy-process";
import type {
  IdentityAdapter,
  IdentityStatus,
  PeerIdentity,
  SelfIdentity,
  Verified,
} from "./identity";

const TIMEOUT_MS = 5_000;
/** One node's answer, with its capability map. */
const WHOIS_LIMIT_BYTES = 256 * 1024;
/** A status with every peer of a large tailnet. */
const STATUS_LIMIT_BYTES = 8 * 1024 * 1024;

type Json = Record<string, unknown>;
const refuse = (why: string): { ok: false; why: string } => ({
  ok: false,
  why,
});

const UNREADABLE = "Tailscale answered in a form World doesn't recognize.";
const SLOW = "Tailscale didn't answer in time.";
const MISSING = "Tailscale isn't installed on this computer.";
const NOT_RUNNING = "Tailscale isn't running on this computer.";
const SIGNED_OUT = "Tailscale is signed out on this computer.";

const node = (value: unknown): string | null =>
  typeof value === "string" && NODE_ID.test(value) ? value : null;

/** A list of plain IP addresses; null when any entry is something else. */
function addresses(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const list = value.filter(
    (each): each is string => typeof each === "string" && isIP(each) !== 0,
  );
  return list.length === value.length ? list : null;
}

/** The address a single-address prefix names (`198.51.100.7/32`), else null. */
function singleAddress(prefix: unknown): string | null {
  if (typeof prefix !== "string") return null;
  const [address = "", bits, ...rest] = prefix.split("/");
  const family = isIP(address);
  return family !== 0 &&
    rest.length === 0 &&
    bits === (family === 4 ? "32" : "128")
    ? address
    : null;
}

/** @internal Who `whois --json` says owns `address`, or why nobody is verified. */
export function parseWhois(
  text: string,
  address: string,
): Verified<PeerIdentity> {
  const answer = parseJsonObject(text);
  const owner = asRecord(answer?.Node);
  const profile = asRecord(answer?.UserProfile);
  const id = node(owner?.StableID);
  if (!owner || !profile || !id || !Array.isArray(owner.Addresses))
    return refuse(UNREADABLE);
  // Tailscale answered about another node than the one asked for.
  if (!owner.Addresses.some((each) => singleAddress(each) === address))
    return refuse(UNREADABLE);
  const { Tags: tags } = owner;
  if (tags !== undefined && tags !== null) {
    if (!Array.isArray(tags)) return refuse(UNREADABLE);
    if (tags.length > 0)
      return refuse("That computer is tagged, so it stands for no person.");
  }
  const login = parseLogin(profile.LoginName);
  return login
    ? { ok: true, value: { login, node: id } }
    : refuse("Tailscale names no person for that computer.");
}

/** Why a status means nobody can be verified, or null when it is running. */
function notRunning(
  status: Json,
): { state: IdentityStatus["state"]; why: string } | null {
  switch (status.BackendState) {
    case "Running":
      return null;
    case "NeedsLogin":
    case "NeedsMachineAuth":
      return { state: "signed_out", why: SIGNED_OUT };
    case "NoState":
    case "Stopped":
    case "Starting":
      return { state: "stopped", why: NOT_RUNNING };
    default:
      return { state: "failed", why: UNREADABLE };
  }
}

function selfOf(status: Json): Verified<SelfIdentity> {
  const self = asRecord(status.Self);
  const id = node(self?.ID);
  const own = addresses(self?.TailscaleIPs);
  return id && own
    ? { ok: true, value: { node: id, addresses: own } }
    : refuse(UNREADABLE);
}

/** The first address of the one peer with this stable id. */
function peerAddress(status: Json, id: string): Verified<string> {
  const peers = Object.values(asRecord(status.Peer) ?? {}).filter(
    (peer) => asRecord(peer)?.ID === id,
  );
  if (peers.length === 0)
    return refuse("That person's computer isn't on this Tailscale network.");
  const found = peers.length === 1 ? asRecord(peers[0]) : null;
  const [first] = addresses(found?.TailscaleIPs) ?? [];
  return first ? { ok: true, value: first } : refuse(UNREADABLE);
}

/** Tailscale through the person's own command line. */
export function tailscaleIdentity(
  process: CopyProcess = spawnCopyProcess,
): IdentityAdapter {
  const call = (
    argv: string[],
    maxOutputBytes: number,
    withinMs = TIMEOUT_MS,
  ) =>
    callEngine(
      (command, timeoutMs) =>
        runBounded(command, { timeoutMs, maxOutputBytes }, process),
      ["tailscale", ...argv],
      Math.min(withinMs, TIMEOUT_MS),
    );

  /** A running Tailscale's status, or its state and reason. */
  async function running(peers: boolean): Promise<
    | { ok: true; status: Json }
    | {
        ok: false;
        state: IdentityStatus["state"];
        why: string;
        version?: string;
      }
  > {
    const outcome = await call(
      ["status", "--json", `--peers=${peers}`],
      STATUS_LIMIT_BYTES,
    );
    if (outcome.kind === "missing")
      return { ok: false, state: "missing", why: MISSING };
    if (outcome.kind === "timeout")
      return { ok: false, state: "failed", why: SLOW };
    if (outcome.kind === "failed")
      return { ok: false, state: "stopped", why: NOT_RUNNING };
    const status = parseJsonObject(outcome.stdout);
    if (!status) return { ok: false, state: "failed", why: UNREADABLE };
    const down = notRunning(status);
    return down
      ? { ok: false, ...down, ...versionOf(status) }
      : { ok: true, status };
  }

  async function whois(
    address: string,
    withinMs?: number,
  ): Promise<Verified<PeerIdentity>> {
    if (isIP(address) === 0) return refuse("That isn't a network address.");
    const outcome = await call(
      ["whois", "--json", address],
      WHOIS_LIMIT_BYTES,
      withinMs,
    );
    if (outcome.kind === "ok") return parseWhois(outcome.stdout, address);
    if (outcome.kind === "missing") return refuse(MISSING);
    if (outcome.kind === "timeout") return refuse(SLOW);
    return refuse("Tailscale knows nobody at that address.");
  }

  return {
    whois,
    async self() {
      const answer = await running(false);
      return answer.ok ? selfOf(answer.status) : refuse(answer.why);
    },
    async locate(id) {
      const answer = await running(true);
      if (!answer.ok) return refuse(answer.why);
      const address = peerAddress(answer.status, id);
      if (!address.ok) return address;
      const owner = await whois(address.value);
      if (!owner.ok) return owner;
      return owner.value.node === id
        ? { ok: true, value: { ...owner.value, address: address.value } }
        : refuse(UNREADABLE);
    },
    async status() {
      const answer = await running(false);
      if (!answer.ok)
        return {
          state: answer.state,
          detail: answer.why,
          version: answer.version ?? null,
        };
      const self = selfOf(answer.status);
      return {
        state: self.ok ? "ready" : "failed",
        detail: self.ok
          ? "Verifies who the other person in a share is."
          : self.why,
        version: versionOf(answer.status).version ?? null,
      };
    },
  };
}

/** The version, only when it is one plain word. */
function versionOf(status: Json): { version?: string } {
  return typeof status.Version === "string" &&
    /^[\w.+-]{1,64}$/.test(status.Version)
    ? { version: status.Version }
    : {};
}
