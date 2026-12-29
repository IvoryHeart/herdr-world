import { describe, expect, test } from "bun:test";
import { createNetworkListeners } from "../service/network-listeners";
import { createSignIns, SIGN_IN_HEADER } from "./sign-in";
import {
  createSignInHttp,
  oneTimeLink,
  reachableOrigins,
  SIGN_IN_PATH,
} from "./sign-in-http";
import { memorySignInStorage } from "./sign-in-store";

const LAN = ["192.0.2.20", "198.51.100.7"];

function setup(
  options: { host?: string; generated?: boolean; offered?: boolean } = {},
) {
  let time = 1_900_000_000_000;
  const signIns = createSignIns({
    clock: { now: () => time },
    storage: memorySignInStorage(),
    secretId: "secret-1",
  });
  const opened: string[] = [];
  const stopped: string[] = [];
  const network = createNetworkListeners({
    offered: options.offered ?? true,
    addresses: () => LAN,
    open: (address) => {
      opened.push(address);
      return { stop: () => stopped.push(address) };
    },
    log: () => {},
  });
  const http = createSignInHttp({
    config: {
      host: options.host ?? "127.0.0.1",
      generatedAuthToken:
        (options.generated ?? true) ? "synthetic-key" : undefined,
    },
    signIns,
    network,
    addresses: () => LAN,
  });
  const call = (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = { [SIGN_IN_HEADER]: "1" },
    session: string | null = null,
  ) => {
    const url = new URL(`http://127.0.0.1:8790${SIGN_IN_PATH}${path}`);
    return http.handle(
      new Request(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      url,
      8790,
      session,
    );
  };
  const admit = (token: string) =>
    signIns.admit(token, "computer", null, time + 86_400_000);
  return {
    signIns,
    http,
    call,
    admit,
    opened,
    stopped,
    pass: (ms: number) => (time += ms),
  };
}

describe("sign-in API", () => {
  test("every change needs World's own header and refuses other sites", async () => {
    const { call, admit, signIns } = setup();
    admit("token-a");
    const changes: [string, string, unknown][] = [
      ["POST", "/pair", undefined],
      ["DELETE", "/devices?id=all", undefined],
      ["PUT", "/network", { on: true }],
      ["PUT", "/password", { password: "river lantern moss" }],
      ["DELETE", "/password", undefined],
    ];
    for (const [method, path, body] of changes) {
      expect((await call(method, path, body, {})).status).toBe(403);
      expect(
        (
          await call(method, path, body, {
            [SIGN_IN_HEADER]: "1",
            "sec-fetch-site": "cross-site",
          })
        ).status,
      ).toBe(403);
    }
    expect(signIns.list(null)).toHaveLength(1);
    expect(signIns.network()).toBe(false);
    expect(signIns.hasPassword()).toBe(false);
  });

  test("lists devices, history and the network switch", async () => {
    const { call, admit } = setup();
    admit("token-a");
    admit("token-b");
    const response = await call("GET", "", undefined, {}, "token-b");
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json();
    expect(body).toMatchObject({
      password: "none",
      network: { offered: true, on: false, addresses: [] },
    });
    expect(body.devices.map((d: { current: boolean }) => d.current)).toEqual([
      true,
      false,
    ]);
    expect(body.history[0]).toMatchObject({ event: "added" });
    expect(JSON.stringify(body)).not.toContain("token-");
  });

  test("signs out one device or every other one", async () => {
    const { call, admit, signIns } = setup();
    for (const token of ["token-a", "token-b", "token-c"]) admit(token);
    const other = signIns.list("token-a").find((d) => !d.current)!;
    const one = await call("DELETE", `/devices?id=${other.id}`);
    expect(await one.json()).toEqual({ ok: true, signed_out: 1 });
    const all = await call(
      "DELETE",
      "/devices?id=all",
      undefined,
      { [SIGN_IN_HEADER]: "1" },
      "token-a",
    );
    expect(await all.json()).toEqual({ ok: true, signed_out: 1 });
    expect(signIns.list("token-a").map((d) => d.current)).toEqual([true]);
  });

  test("the network switch listens on this computer's addresses, then stops", async () => {
    const { call, signIns, opened, stopped, http } = setup();
    expect(http.applyNetwork()).toEqual([]);
    const on = await call("PUT", "/network", { on: true });
    expect(await on.json()).toMatchObject({
      network: { on: true, addresses: LAN },
      listening: LAN,
    });
    expect(opened).toEqual(LAN);
    const pair = await (await call("POST", "/pair")).json();
    expect(pair.addresses.map((a: { origin: string }) => a.origin)).toEqual([
      "http://192.0.2.20:8790",
      "http://198.51.100.7:8790",
    ]);
    expect(pair.addresses[0].link).toBe(
      oneTimeLink("http://192.0.2.20:8790", pair.secret),
    );
    expect((await call("PUT", "/network", { on: "yes" })).status).toBe(400);
    await call("PUT", "/network", { on: false });
    expect(stopped).toEqual(LAN);
    expect(signIns.network()).toBe(false);
    expect(
      signIns
        .history()
        .filter((e) => e.event === "changed")
        .map((e) => e.reason),
    ).toEqual(["network-off", "network-on"]);
  });

  test("a World whose host was set has no switch", async () => {
    const { call, signIns } = setup({ host: "0.0.0.0", offered: false });
    expect((await call("PUT", "/network", { on: true })).status).toBe(409);
    expect(signIns.network()).toBe(false);
    const body = await (await call("GET", "")).json();
    expect(body.network).toEqual({ offered: false, on: true, addresses: LAN });
  });

  test("pairing offers no address when nothing beyond this computer can reach it", async () => {
    const { call } = setup();
    const pair = await (await call("POST", "/pair")).json();
    expect(pair.addresses).toEqual([]);
    expect(pair.local).toBe("http://localhost:8790");
    expect(pair.code).toMatch(/^\d{6}$/);
    const state = await (await call("GET", `/pair?id=${pair.id}`)).json();
    expect(state).toMatchObject({ state: "waiting", code_off: false });
    await call("DELETE", `/pair?id=${pair.id}`);
    expect(await (await call("GET", `/pair?id=${pair.id}`)).json()).toEqual({
      state: "expired",
    });
  });

  test("a chosen password must be long enough, and signs out the others", async () => {
    const { call, admit, signIns } = setup();
    admit("token-a");
    admit("token-b");
    const short = await call(
      "PUT",
      "/password",
      { password: "hunter2" },
      { [SIGN_IN_HEADER]: "1" },
      "token-a",
    );
    expect(short.status).toBe(400);
    expect(signIns.list(null)).toHaveLength(2);
    const set = await call(
      "PUT",
      "/password",
      { password: "river lantern moss" },
      { [SIGN_IN_HEADER]: "1" },
      "token-a",
    );
    expect(set.status).toBe(200);
    expect(signIns.hasPassword()).toBe(true);
    expect(signIns.list("token-a").map((d) => d.current)).toEqual([true]);
    expect((await (await call("GET", "")).json()).password).toBe("chosen");
  });

  test("a password from the service configuration cannot be changed here", async () => {
    const { call, signIns } = setup({ generated: false });
    const response = await call("PUT", "/password", {
      password: "river lantern moss",
    });
    expect(response.status).toBe(409);
    expect(signIns.hasPassword()).toBe(false);
    expect((await (await call("GET", "")).json()).password).toBe("config");
  });

  test("unknown routes are not found", async () => {
    const { call } = setup();
    expect((await call("GET", "/elsewhere")).status).toBe(404);
  });
});

test("another device is only offered addresses it can reach", () => {
  expect(reachableOrigins({ host: "127.0.0.1" }, 8787, ["127.0.0.1"])).toEqual(
    [],
  );
  expect(
    reachableOrigins({ host: "0.0.0.0" }, 8787, LAN, "http://localhost:8787"),
  ).toEqual(["http://192.0.2.20:8787", "http://198.51.100.7:8787"]);
  expect(
    reachableOrigins(
      { host: "127.0.0.1", publicOrigin: "https://world.example" },
      8787,
      [],
    ),
  ).toEqual(["https://world.example"]);
  expect(
    reachableOrigins(
      { host: "0.0.0.0", tls: {} as never },
      8787,
      ["192.0.2.1", "192.0.2.2", "192.0.2.3", "192.0.2.4", "192.0.2.5"],
      "https://world.example",
    ),
  ).toHaveLength(4);
});
