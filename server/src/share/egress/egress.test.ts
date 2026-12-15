/** A shared container's internet access: only public addresses, decided and connected by World (openspec share-world, D11). */
import { expect, test } from "bun:test";
import { fakeScheduler } from "../testing/container";
import { EGRESS_LIMITS, startEgress } from "./egress";
import { EGRESS_KIND, EGRESS_WINDOW } from "./frames";
import { isPublicAddress, refusedName, vetHost } from "./policy";
import { fakeInternet, fakeRelay } from "./testing/fakes";

/** Builds a private address in parts, so no private literal is committed. */
const ip = (...octets: number[]) => octets.join(".");

/** A public address the fake resolver answers with; nothing is dialled. */
const PUBLIC = "1.1.1.1";

test.each([
  "127.0.0.1",
  ip(10, 1, 2, 3),
  ip(172, 17, 0, 1),
  ip(192, 168, 65, 254),
  ip(100, 101, 102, 103),
  "169.254.169.254",
  "0.0.0.0",
  "224.0.0.1",
  "198.51.100.7",
  "::1",
  "::",
  "::ffff:127.0.0.1",
  "::ffff:" + ip(10, 0, 0, 1),
  "64:ff9b::a00:1",
  "2002:a00:1::1",
  ["fd7a", "115c", "a1e0", ":1"].join(":"),
  "fe80::1",
  "ff02::1",
  "not an address",
])("%s is never reached", (address) => {
  expect(isPublicAddress(address)).toBe(false);
});

test("public addresses are reached, but none of this computer's own", () => {
  expect(isPublicAddress(PUBLIC)).toBe(true);
  expect(isPublicAddress("2606:4700:4700::1111")).toBe(true);
  expect(isPublicAddress(PUBLIC, [PUBLIC])).toBe(false);
  expect(
    isPublicAddress("2606:4700:4700::1111", ["2606:4700:4700::1111%en0"]),
  ).toBe(false);
});

test.each([
  "localhost",
  "host.docker.internal",
  "host.containers.internal",
  "printer.local",
  "nas",
  "router.lan",
  "box.home.arpa",
  "1.0.0.127.in-addr.arpa",
  "bad_name.example.test",
])("the name %s is refused before it is looked up", (name) => {
  expect(refusedName(name)).not.toBeNull();
});

test("a name is reached only when every address it has is public", async () => {
  const answers: Record<string, string[]> = {
    "registry.example.test": [PUBLIC, "2606:4700:4700::1111"],
    "split.example.test": [PUBLIC, ip(10, 0, 0, 8)],
    "empty.example.test": [],
  };
  const ports = {
    resolve: async (name: string) => {
      const found = answers[name];
      if (!found) throw new Error("not found");
      return found;
    },
    ownAddresses: () => [],
  };
  expect(await vetHost("Registry.Example.Test.", ports)).toEqual({
    ok: true,
    addresses: [PUBLIC, "2606:4700:4700::1111"],
  });
  for (const name of [
    "split.example.test",
    "empty.example.test",
    "gone.example.test",
    ip(10, 0, 0, 1),
  ])
    expect((await vetHost(name, ports)).ok).toBe(false);
  expect(await vetHost(PUBLIC, ports)).toEqual({
    ok: true,
    addresses: [PUBLIC],
  });
});

function session(options: { allowed?: () => boolean } = {}) {
  const relay = fakeRelay();
  const internet = fakeInternet();
  const scheduler = fakeScheduler();
  const logs: string[] = [];
  const egress = startEgress({
    relay: relay.end,
    resolve: async (name) => {
      if (name === "example.test") return [PUBLIC];
      if (name === "inside.example.test") return [ip(192, 168, 1, 20)];
      throw new Error("not found");
    },
    ownAddresses: () => [],
    connect: internet.connect,
    allowed: options.allowed ?? (() => true),
    scheduler,
    log: (message) => logs.push(message),
  });
  const open = (id: number, host: string, port = 443) =>
    relay.send(
      EGRESS_KIND.open,
      id,
      Buffer.from(JSON.stringify({ host, port })),
    );
  const answer = (id: number) =>
    relay.next(
      (frame) =>
        frame.id === id &&
        (frame.kind === EGRESS_KIND.opened ||
          frame.kind === EGRESS_KIND.refused),
    );
  return { relay, internet, scheduler, logs, egress, open, answer };
}

test("the relay's port is known once it listens; one that never does is ended", async () => {
  const { relay, egress } = session();
  const port = Buffer.alloc(2);
  port.writeUInt16BE(3128);
  relay.send(EGRESS_KIND.ready, 0, port);
  expect(await egress.ready).toBe(3128);
  const late = session();
  await late.scheduler.fire();
  expect(await late.egress.ready).toBeNull();
  expect(late.relay.stopped).toBe(true);
});

test("a public name is looked up and connected by World, to the address it checked", async () => {
  const { relay, internet, open, answer } = session();
  const made = internet.nextSocket();
  open(1, "example.test", 443);
  expect((await answer(1)).kind).toBe(EGRESS_KIND.opened);
  const socket = await made;
  expect(internet.tried).toEqual([`${PUBLIC}:443`]);
  // Both ways, each side giving the other's bytes back as credit.
  relay.send(EGRESS_KIND.data, 1, Buffer.from("hello"));
  const credit = await relay.next(
    (frame) => frame.kind === EGRESS_KIND.credit && frame.id === 1,
  );
  expect(credit.payload.readUInt32BE(0)).toBe(5);
  expect(Buffer.concat(socket.received).toString()).toBe("hello");
  socket.events.data(Buffer.from("world"));
  const back = await relay.next(
    (frame) => frame.kind === EGRESS_KIND.data && frame.id === 1,
  );
  expect(back.payload.toString()).toBe("world");
  relay.send(EGRESS_KIND.end, 1);
  socket.events.end();
  expect((await relay.next((frame) => frame.kind === EGRESS_KIND.end)).id).toBe(
    1,
  );
  expect(socket.ended).toBe(true);
  // The relay's program closed it: World's socket goes, and the id is free.
  relay.send(EGRESS_KIND.close, 1);
  open(1, "example.test");
  expect((await answer(1)).kind).toBe(EGRESS_KIND.opened);
  expect(socket.destroyed).toBe(true);
});

test.each([
  ["this computer", "127.0.0.1"],
  ["the local network", ip(192, 168, 1, 20)],
  ["a name inside", "inside.example.test"],
  ["the tailnet", ip(100, 100, 100, 100)],
  ["Docker's host name", "host.docker.internal"],
  ["the bridge gateway", ip(172, 17, 0, 1)],
])("%s is refused, and nothing is dialled", async (_what, host) => {
  const { internet, open, answer } = session();
  open(7, host, 22);
  const refused = await answer(7);
  expect(refused.kind).toBe(EGRESS_KIND.refused);
  expect(refused.payload.toString()).not.toBe("");
  expect(internet.tried).toEqual([]);
});

test("a share that no longer has internet access refuses every new connection", async () => {
  let allowed = true;
  const { internet, open, answer } = session({ allowed: () => allowed });
  open(1, "example.test");
  expect((await answer(1)).kind).toBe(EGRESS_KIND.opened);
  allowed = false;
  open(2, "example.test");
  const refused = await answer(2);
  expect(refused.kind).toBe(EGRESS_KIND.refused);
  expect(refused.payload.toString()).toContain("no internet access");
  expect(internet.tried).toHaveLength(1);
});

test("more connections at once than allowed are refused", async () => {
  const { internet, open, answer } = session();
  for (let id = 1; id <= EGRESS_LIMITS.atOnce; id++) {
    open(id, "example.test");
    expect((await answer(id)).kind).toBe(EGRESS_KIND.opened);
  }
  open(EGRESS_LIMITS.atOnce + 1, "example.test");
  expect((await answer(EGRESS_LIMITS.atOnce + 1)).kind).toBe(
    EGRESS_KIND.refused,
  );
  expect(internet.tried).toHaveLength(EGRESS_LIMITS.atOnce);
});

test("bytes past the window, or before World connected, end that connection only", async () => {
  const { relay, internet, open, answer } = session();
  const made = internet.nextSocket();
  open(1, "example.test");
  await answer(1);
  const socket = await made;
  socket.stuck = true;
  const chunk = Buffer.alloc(64 * 1024);
  for (let sent = 0; sent <= EGRESS_WINDOW; sent += chunk.length)
    relay.send(EGRESS_KIND.data, 1, chunk);
  expect(
    (await relay.next((frame) => frame.kind === EGRESS_KIND.close)).id,
  ).toBe(1);
  expect(socket.destroyed).toBe(true);
  relay.send(EGRESS_KIND.data, 9, Buffer.from("early"));
  open(2, "example.test");
  expect((await answer(2)).kind).toBe(EGRESS_KIND.opened);
});

test("a frame that breaks the rules ends the relay", async () => {
  const { relay, egress, logs } = session();
  relay.raw(Buffer.from([0, 0, 0, 0, 99, 0, 0, 0, 1]));
  await egress.gone;
  expect(relay.stopped).toBe(true);
  expect(logs.join()).toContain("broke the rules");
});

test("an open that isn't a host and port is refused", async () => {
  const { relay, answer } = session();
  relay.send(EGRESS_KIND.open, 3, Buffer.from("{not json"));
  expect((await answer(3)).payload.toString()).toContain("host and port");
});
