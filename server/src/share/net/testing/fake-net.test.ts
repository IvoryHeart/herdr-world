import { expect, test } from "bun:test";
import { fakeDirectNet, fakeEndpointId } from "./fake-net";

const KEY_A = new Uint8Array(32).fill(1);
const KEY_B = new Uint8Array(32).fill(2);
const A = fakeEndpointId(KEY_A);
const B = fakeEndpointId(KEY_B);

async function pair() {
  const network = fakeDirectNet();
  const a = await network.net.bind(KEY_A, true);
  const b = await network.net.bind(KEY_B, false);
  const dialled = await b.dial(A);
  const accepted = (await a.incoming())!;
  return { network, a, b, dialled, accepted };
}

test("an endpoint is found by its id alone, and each side names the other as verified", async () => {
  const { network, a, b, dialled, accepted } = await pair();
  expect([a.id, b.id]).toEqual([A, B]);
  expect(dialled.remote).toBe(A);
  expect(accepted.remote).toBe(B);
  expect(network.dials).toEqual([{ from: B, to: A }]);
  expect([network.isListening(A), network.isListening(B)]).toEqual([
    true,
    false,
  ]);
  // One that doesn't listen can't be reached, however it is asked.
  await expect(a.dial(B)).rejects.toThrow("couldn't be reached");
});

test("bytes cross a stream in order, and finishing ends it with null", async () => {
  const { dialled, accepted } = await pair();
  const out = await dialled.open();
  await out.write(new Uint8Array([1, 2, 3]));
  await out.finish();
  const there = (await accepted.accept())!;
  expect([...((await there.read(2)) ?? [])]).toEqual([1, 2]);
  expect([...((await there.read(10)) ?? [])]).toEqual([3]);
  expect(await there.read(10)).toBeNull();
  // The other way still works until it is finished too.
  await there.write(new Uint8Array([9]));
  expect([...((await out.read(10)) ?? [])]).toEqual([9]);
});

test("a writer waits while the reader holds a window's worth, and goes on as it reads", async () => {
  const { dialled, accepted } = await pair();
  const out = await dialled.open();
  const there = (await accepted.accept())!;
  await out.write(new Uint8Array(256 * 1024));
  let written = false;
  const next = out.write(new Uint8Array(1)).then(() => {
    written = true;
  });
  await Promise.resolve();
  expect(written).toBe(false);
  await there.read(1024);
  await next;
  expect(written).toBe(true);
});

test("an aborted stream fails both sides' reads and writes", async () => {
  const { dialled, accepted } = await pair();
  const out = await dialled.open();
  const there = (await accepted.accept())!;
  const waiting = there.read(10);
  out.abort();
  await expect(waiting).rejects.toThrow("reset");
  await expect(out.write(new Uint8Array(1))).rejects.toThrow("ended");
  await expect(there.write(new Uint8Array(1))).rejects.toThrow("ended");
});

test("an endpoint that is down is not reached, and can't reach out", async () => {
  const network = fakeDirectNet();
  const a = await network.net.bind(KEY_A, true);
  const b = await network.net.bind(KEY_B, true);
  network.down.add(A);
  await expect(b.dial(A)).rejects.toThrow("couldn't be reached");
  await expect(a.dial(B)).rejects.toThrow("couldn't be reached");
  network.down.clear();
  expect((await b.dial(A)).remote).toBe(A);
});

test("closing either side, or its endpoint, ends the connection and its streams", async () => {
  const one = await pair();
  const stream = await one.dialled.open();
  const there = (await one.accepted.accept())!;
  const read = there.read(1);
  one.dialled.close();
  await expect(read).rejects.toThrow();
  expect(await one.accepted.accept()).toBeNull();
  await expect(one.dialled.open()).rejects.toThrow("closed");
  await expect(stream.write(new Uint8Array(1))).rejects.toThrow();

  const two = await pair();
  await two.a.close();
  expect(two.network.isBound(A)).toBe(false);
  expect(await two.a.incoming()).toBeNull();
  await expect(two.dialled.open()).rejects.toThrow("closed");
  await expect(two.b.dial(A)).rejects.toThrow("couldn't be reached");
});

test("a key already listening can't be bound to listen again, but may dial as a caller", async () => {
  const network = fakeDirectNet();
  const a = await network.net.bind(KEY_A, true);
  await expect(network.net.bind(KEY_A, true)).rejects.toThrow("already bound");
  const caller = await network.net.bind(KEY_A, false);
  const b = await network.net.bind(KEY_B, true);
  expect((await caller.dial(B)).remote).toBe(B);
  // Closing the caller leaves the listening endpoint bound.
  await caller.close();
  expect(network.isBound(A)).toBe(true);
  await a.close();
  await b.close();
  expect(network.binds()).toBe(3);
});
