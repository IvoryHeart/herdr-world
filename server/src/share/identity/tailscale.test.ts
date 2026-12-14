import { describe, expect, test } from "bun:test";
import { type CopyProcess, CopyProcessTimeout } from "../copy-process";
import { parseWhois, tailscaleIdentity } from "./tailscale";

/**
 * Synthetic answers in the shapes of Tailscale's own source; addresses are
 * documentation ones. No live Tailscale runs here.
 */
const ADDRESS = "198.51.100.7";
const person = (patch: object = {}, node: object = {}) => ({
  Node: {
    ID: 9007199254740991,
    StableID: "nDevB1",
    Name: "desk.example.test.",
    User: 1,
    Addresses: [`${ADDRESS}/32`, "2001:db8::7/128"],
    ...node,
  },
  UserProfile: { ID: 1, LoginName: "Dev-B@Example.test", DisplayName: "Dev B" },
  CapMap: null,
  ...patch,
});
const running = (patch: object = {}) => ({
  Version: "1.80.0-t0123456789",
  TUN: true,
  BackendState: "Running",
  TailscaleIPs: ["198.51.100.1", "2001:db8::1"],
  Self: {
    ID: "nDevA1",
    HostName: "studio",
    UserID: 2,
    TailscaleIPs: ["198.51.100.1", "2001:db8::1"],
  },
  Peer: {
    "nodekey:aa": { ID: "nDevB1", TailscaleIPs: [ADDRESS, "2001:db8::7"] },
    "nodekey:bb": { ID: "nOther", TailscaleIPs: ["198.51.100.8"] },
  },
  ...patch,
});

type Reply = { code?: number; text?: string; error?: Error };

/** A Tailscale that answers each subcommand as told and records every argv. */
function tailscale(replies: { status?: Reply; whois?: Reply }) {
  const calls: { argv: readonly string[]; limit?: number }[] = [];
  const run: CopyProcess = async (argv, options) => {
    calls.push({ argv, limit: options.maxOutputBytes });
    const reply = argv[1] === "whois" ? replies.whois : replies.status;
    if (!reply) throw new Error(`unexpected ${argv.join(" ")}`);
    if (reply.error) throw reply.error;
    return {
      code: reply.code ?? 0,
      stdout: new TextEncoder().encode(reply.text ?? ""),
      stderr: "",
    };
  };
  return { calls, identity: tailscaleIdentity(run) };
}
const json = (value: unknown): Reply => ({ text: JSON.stringify(value) });
const why = (value: { ok: boolean; why?: string }) =>
  value.ok ? "verified" : value.why;

describe("who owns an address", () => {
  test("names the person and computer, through one fixed, bounded command", async () => {
    const { calls, identity } = tailscale({ whois: json(person()) });
    expect(await identity.whois(ADDRESS)).toEqual({
      ok: true,
      value: { login: "dev-b@example.test", node: "nDevB1" },
    });
    expect(calls).toEqual([
      { argv: ["tailscale", "whois", "--json", ADDRESS], limit: 256 * 1024 },
    ]);
    // Asked again every time: an answer is never remembered.
    await identity.whois(ADDRESS);
    expect(calls).toHaveLength(2);
  });

  test("an address that is not one never reaches a command", async () => {
    const { calls, identity } = tailscale({});
    for (const address of ["", "--help", "desk.example.test", "198.51.100.7:1"])
      expect((await identity.whois(address)).ok).toBe(false);
    expect(calls).toEqual([]);
  });

  test("anything but a whole, matching answer verifies nobody", () => {
    const bad: [unknown, string][] = [
      ["", "recognize"],
      [[], "recognize"],
      [{}, "recognize"],
      [person({ Node: null }), "recognize"],
      [person({ UserProfile: null }), "recognize"],
      [person({}, { StableID: 7 }), "recognize"],
      [person({}, { StableID: "" }), "recognize"],
      [person({}, { Addresses: undefined }), "recognize"],
      // Another node's answer, or a subnet that merely contains the address.
      [person({}, { Addresses: ["198.51.100.9/32"] }), "recognize"],
      [person({}, { Addresses: ["198.51.100.7/24"] }), "recognize"],
      [person({}, { Tags: "tag:server" }), "recognize"],
      [person({}, { Tags: ["tag:server"] }), "tagged"],
      [person({ UserProfile: { LoginName: "tagged-devices" } }), "no person"],
      [person({ UserProfile: { LoginName: "" } }), "no person"],
      [person({ UserProfile: {} }), "no person"],
    ];
    for (const [value, reason] of bad)
      expect(
        why(
          parseWhois(
            typeof value === "string" ? value : JSON.stringify(value),
            ADDRESS,
          ),
        ),
      ).toContain(reason);
    expect(
      parseWhois(JSON.stringify(person({}, { Tags: [] })), ADDRESS).ok,
    ).toBe(true);
  });

  test("missing, slow, failing or flooding Tailscale verifies nobody", async () => {
    const missing = Object.assign(new Error("spawn"), { code: "ENOENT" });
    for (const [reply, reason] of [
      [{ error: missing }, "isn't installed"],
      [{ error: new CopyProcessTimeout("tailscale", 5000) }, "in time"],
      [{ code: 1 }, "knows nobody"],
      [{ error: new Error("tailscale printed more than 9 bytes") }, "nobody"],
    ] as const)
      expect(
        why(await tailscale({ whois: reply }).identity.whois(ADDRESS)),
      ).toContain(reason);
  });
});

describe("this computer and a known one", () => {
  test("self is the running node's own id and addresses", async () => {
    const { calls, identity } = tailscale({ status: json(running()) });
    expect(await identity.self()).toEqual({
      ok: true,
      value: { node: "nDevA1", addresses: ["198.51.100.1", "2001:db8::1"] },
    });
    expect(calls[0]?.argv).toEqual([
      "tailscale",
      "status",
      "--json",
      "--peers=false",
    ]);
  });

  test("every state but running verifies nobody and is listed as it is", async () => {
    for (const [reply, state, reason] of [
      [
        { error: Object.assign(new Error(""), { code: "ENOENT" }) },
        "missing",
        "isn't installed",
      ],
      [{ code: 1 }, "stopped", "isn't running"],
      [json(running({ BackendState: "Stopped" })), "stopped", "isn't running"],
      [
        json(running({ BackendState: "NeedsLogin" })),
        "signed_out",
        "signed out",
      ],
      [json(running({ BackendState: "Odd" })), "failed", "recognize"],
      [{ text: "not json" }, "failed", "recognize"],
      [json(running({ Self: {} })), "failed", "recognize"],
      [
        json(running({ Self: { ID: "nDevA1", TailscaleIPs: ["everywhere"] } })),
        "failed",
        "recognize",
      ],
    ] as [Reply, string, string][]) {
      const { identity } = tailscale({ status: reply });
      expect(why(await identity.self())).toContain(reason);
      expect(await identity.status()).toMatchObject({ state });
      expect((await identity.locate("nDevB1")).ok).toBe(false);
    }
    expect(
      await tailscale({ status: json(running()) }).identity.status(),
    ).toMatchObject({ state: "ready", version: "1.80.0-t0123456789" });
  });

  test("a known computer is found by its id and verified where it is", async () => {
    const found = tailscale({
      status: json(running()),
      whois: json(person()),
    });
    expect(await found.identity.locate("nDevB1")).toEqual({
      ok: true,
      value: { login: "dev-b@example.test", node: "nDevB1", address: ADDRESS },
    });
    expect(why(await found.identity.locate("nGone"))).toContain(
      "isn't on this Tailscale network",
    );
  });

  test("a computer whose address now belongs to another is refused", async () => {
    const moved = tailscale({
      status: json(running()),
      whois: json(person({}, { StableID: "nOther" })),
    });
    expect((await moved.identity.locate("nDevB1")).ok).toBe(false);
    const twice = tailscale({
      status: json(
        running({
          Peer: {
            a: { ID: "nDevB1", TailscaleIPs: [ADDRESS] },
            b: { ID: "nDevB1", TailscaleIPs: ["198.51.100.8"] },
          },
        }),
      ),
    });
    expect((await twice.identity.locate("nDevB1")).ok).toBe(false);
  });
});
