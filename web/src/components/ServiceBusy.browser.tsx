import { clock as fixtureTime } from "../world/testing/installTestClock";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { bridge } from "../api";
import { WorldTopbarStatus } from "../features/setup/WorldStatus";
import type { WorldRuntimeState } from "../world/runtimeStore";
import type { WorldObject } from "../world/worldObject";
import "../styles/tokens.css";
import "../styles/base.css";
import "../world/world-stage.css";

/**
 * A busy service (#1669): World answers one heartbeat 8 s late on an open
 * socket. The page must stay connected on the same socket and generation,
 * keep a read in flight and what it shows, and say World is busy until the
 * answer arrives.
 */
const failures: string[] = [];
function check(condition: boolean, message: string) {
  if (!condition) failures.push(message);
}

/** A synthetic World service on the page's own socket. */
class FakeServiceSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instance: FakeServiceSocket | null = null;
  static opened = 0;
  static pingDelayMs = 8000;
  readyState = FakeServiceSocket.CONNECTING;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  closedWith: [number, string] | null = null;
  pings = 0;
  constructor() {
    FakeServiceSocket.instance = this;
    FakeServiceSocket.opened += 1;
    window.setTimeout(() => {
      this.readyState = FakeServiceSocket.OPEN;
      this.onopen?.();
      this.deliver({
        hello: true,
        bridge_protocol_version: 2,
        default_connection_id: "fixture-host",
        capabilities: { connection_id: true, connection_scoped_http: true },
      });
    }, 0);
  }
  deliver(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
  send(raw: string) {
    const { id, method } = JSON.parse(raw) as { id: string; method: string };
    if (method !== "bridge.ping") return; // Other reads stay in flight.
    this.pings += 1;
    // Only the first ping is late, as while the service reads a transcript.
    const delay = this.pings === 1 ? FakeServiceSocket.pingDelayMs : 0;
    window.setTimeout(() => this.deliver({ id, result: { ok: true } }), delay);
  }
  close(code = 1000, reason = "") {
    this.closedWith = [code, reason];
    this.readyState = FakeServiceSocket.CLOSED;
    this.onclose?.({ code, reason });
  }
}

const runtime = {
  status: "ready",
  error: null,
} as unknown as WorldRuntimeState;
const world = {
  hosts: [],
  coverage: { spaces: 6, agents: 30 },
} as unknown as WorldObject;

async function run() {
  Object.assign(window, { WebSocket: FakeServiceSocket });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  flushSync(() =>
    root.render(
      <WorldTopbarStatus
        runtime={runtime}
        world={world}
        selectedHostLabel="All hosts"
      />,
    ),
  );
  bridge.connect();
  await fixtureTime.advance(10);
  check(bridge.status === "connected", "The fixture page connects");
  const socket = FakeServiceSocket.instance!;
  const generation = bridge.clientGeneration;
  let readSettled = false;
  const read = bridge.call("world.snapshot", {}, 120_000);
  read.then(
    () => (readSettled = true),
    () => (readSettled = true),
  );
  const note = () => container.querySelector(".world-runtime-busy");
  const status = () =>
    container.querySelector(".world-topbar-status")?.getAttribute("title") ??
    "";

  // The heartbeat sends its first ping after 10 s; it is late from 16 s.
  await fixtureTime.advance(10_000);
  check(socket.pings === 1, "The heartbeat pings once per interval");
  check(!note(), "An answered-in-time wait shows no busy note");
  await fixtureTime.advance(6_100);
  check(
    note()?.textContent === "World is busy" &&
      status().includes("World is busy"),
    "A late ping on an open socket shows World is busy",
  );
  check(
    status().includes("6 observed spaces · 30 observed agents"),
    "A busy World keeps the counts the page shows",
  );
  check(
    bridge.status === "connected" &&
      bridge.clientGeneration === generation &&
      socket.closedWith === null &&
      !readSettled,
    "A late ping keeps the socket, the generation and reads in flight",
  );

  // The ping's answer arrives 8 s after it was sent: busy ends in place.
  await fixtureTime.advance(2_000);
  check(!note(), "The late answer ends the busy note");
  check(
    bridge.status === "connected" &&
      bridge.clientGeneration === generation &&
      FakeServiceSocket.opened === 1 &&
      socket.closedWith === null &&
      !readSettled,
    "After the late answer the page is on the same socket, with nothing reloaded",
  );

  // Later pings answer at once: no busy note, no reconnect.
  await fixtureTime.advance(20_000);
  check(
    !note() && FakeServiceSocket.opened === 1 && socket.pings === 3,
    "Prompt pings after a busy spell neither mark busy nor reconnect",
  );
  root.unmount();
  container.remove();
  bridge.disconnect();
}

run()
  .catch((error) => failures.push(String(error)))
  .finally(() =>
    fetch("/result", { method: "POST", body: JSON.stringify(failures) }),
  );
