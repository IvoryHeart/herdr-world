/**
 * The egress relay program the container runs (containers/pair-box/egress-relay.mjs.txt),
 * run here by this computer's own node, end to end with World's side: a
 * program's HTTPS and HTTP proxy requests become connections World checked and
 * made, and a private address is answered 403 (openspec share-world, D11).
 */
import { afterEach, expect, test } from "bun:test";
import { once } from "node:events";
import { connect, type Socket } from "node:net";
import relayScript from "../../../../containers/pair-box/egress-relay.mjs.txt" with {
  type: "text",
};
import { startLoginProcess } from "../login/process";
import { fakeScheduler } from "../testing/container";
import { type EgressSession, startEgress } from "./egress";
import { fakeInternet } from "./testing/fakes";

/** Builds a private address in parts, so no private literal is committed. */
const ip = (...octets: number[]) => octets.join(".");

const node = Bun.which("node");
const withNode = node ? test : test.skip;
const sessions: EgressSession[] = [];
afterEach(async () => {
  for (const session of sessions.splice(0)) {
    session.stop();
    await session.gone;
  }
});

async function relay() {
  const internet = fakeInternet();
  const session = startEgress({
    relay: startLoginProcess([
      node ?? "node",
      "--input-type=module",
      "-e",
      relayScript,
      "0",
    ]),
    resolve: async (name) => {
      if (name === "example.test") return ["1.1.1.1"];
      throw new Error("not found");
    },
    ownAddresses: () => [],
    connect: internet.connect,
    allowed: () => true,
    scheduler: fakeScheduler(),
    log: () => {},
  });
  sessions.push(session);
  const port = await session.ready;
  if (!port) throw new Error("the relay didn't listen");
  /** A program in the container, connecting to the proxy. */
  const program = async () => {
    const socket = connect({ host: "127.0.0.1", port });
    await once(socket, "connect");
    return socket;
  };
  return { internet, program };
}

/** Everything a socket says until `done` holds. */
async function readUntil(socket: Socket, done: (text: string) => boolean) {
  let text = "";
  while (!done(text)) {
    const [chunk] = (await once(socket, "data")) as [Buffer];
    text += chunk.toString("latin1");
  }
  return text;
}

withNode(
  "CONNECT reaches the checked address, and bytes go both ways",
  async () => {
    const { internet, program } = await relay();
    const socket = await program();
    const made = internet.nextSocket();
    socket.write(
      "CONNECT example.test:443 HTTP/1.1\r\nHost: example.test:443\r\n\r\n",
    );
    expect(
      await readUntil(socket, (text) => text.includes("\r\n\r\n")),
    ).toStartWith("HTTP/1.1 200");
    const far = await made;
    expect([far.address, far.port]).toEqual(["1.1.1.1", 443]);
    socket.write("ping");
    far.events.data(Buffer.from("pong"));
    expect(await readUntil(socket, (text) => text.includes("pong"))).toBe(
      "pong",
    );
    socket.destroy();
  },
);

withNode(
  "a plain HTTP request is sent on as itself, for one request",
  async () => {
    const { internet, program } = await relay();
    const socket = await program();
    const made = internet.nextSocket();
    socket.write(
      "GET http://example.test/files/a.txt?v=1 HTTP/1.1\r\nHost: example.test\r\nProxy-Connection: keep-alive\r\nAccept: */*\r\n\r\n",
    );
    const far = await made;
    expect(far.port).toBe(80);
    expect(await far.receivedUntil((text) => text.includes("\r\n\r\n"))).toBe(
      "GET /files/a.txt?v=1 HTTP/1.1\r\nHost: example.test\r\nAccept: */*\r\nConnection: close\r\n\r\n",
    );
    socket.destroy();
  },
);

withNode(
  "a private address is answered 403, and nothing is dialled",
  async () => {
    const { internet, program } = await relay();
    const socket = await program();
    socket.write(`CONNECT ${ip(10, 0, 0, 1)}:22 HTTP/1.1\r\n\r\n`);
    const answer = await readUntil(
      socket,
      (text) => text.endsWith("\n") && text.includes("\r\n\r\n"),
    );
    expect(answer).toStartWith("HTTP/1.1 403");
    expect(answer).toContain("private address");
    expect(internet.tried).toEqual([]);
  },
);

withNode("what isn't a proxy request is answered 400", async () => {
  const { program } = await relay();
  const socket = await program();
  socket.write("GET /direct HTTP/1.1\r\nHost: x\r\n\r\n");
  expect(
    await readUntil(socket, (text) => text.includes("\r\n\r\n")),
  ).toStartWith("HTTP/1.1 400");
});
