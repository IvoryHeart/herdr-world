import { expect, test } from "bun:test";
import type { Scheduler } from "../service/clock";
import {
  authenticationRetryDelay,
  isSshAuthenticationFailure,
} from "../utils/auth-retry";
import { classifySshTunnelFailure } from "../terminal/ssh-tunnel";
import {
  createEventSubscriptionLoop,
  type EventSubscription,
} from "./subscription-loop";

function schedulerFixture() {
  type Timer = { delay: number; cancelled: boolean; fire(): void };
  const timers: Timer[] = [];
  let waiting: ((timer: Timer) => void) | undefined;
  const scheduler: Scheduler = {
    schedule(callback, delay) {
      const timer: Timer = { delay, cancelled: false, fire: callback };
      if (waiting) {
        const resolve = waiting;
        waiting = undefined;
        resolve(timer);
      } else timers.push(timer);
      return {
        cancel: () => {
          timer.cancelled = true;
        },
      };
    },
  };
  return {
    scheduler,
    next: () =>
      timers.length
        ? Promise.resolve(timers.shift()!)
        : new Promise<Timer>((resolve) => {
            waiting = resolve;
          }),
  };
}

test("SSH authentication diagnostics include permission, passphrase and agent refusal", () => {
  for (const message of [
    "Permission denied (publickey)",
    "incorrect passphrase supplied to decrypt private key",
    "sign_and_send_pubkey: signing failed: agent refused operation",
    "Could not open a connection to your authentication agent.",
    "No supported authentication methods available",
    "Too many authentication failures",
  ]) {
    const error = new Error(message);
    expect(
      isSshAuthenticationFailure(new Error("probe failed", { cause: error })),
    ).toBe(true);
    expect(classifySshTunnelFailure(255, message).kind).toBe("authentication");
  }
  for (const message of [
    "Connection refused",
    "Connection timed out",
    "Host key verification failed",
  ])
    expect(isSshAuthenticationFailure(new Error(message))).toBe(false);
});

test("authentication jitter stays inside exponentially growing capped windows", () => {
  for (const [attempt, window] of [
    30_000, 60_000, 120_000, 240_000, 300_000, 300_000,
  ].entries()) {
    for (const random of [0, 0.5, 1])
      expect(authenticationRetryDelay(attempt, 30_000, () => random)).toBe(
        window * (0.5 + random * 0.5),
      );
  }
});

for (const mode of ["throw", "ready", "closed"] as const)
  test(`SSH ${mode} auth failures back off; Reconnect cancels and retries immediately`, async () => {
    const fx = schedulerFixture();
    let attempts = 0;
    const loop = createEventSubscriptionLoop({
      scheduler: fx.scheduler,
      random: () => 1,
      subscribe: () => {
        attempts++;
        const error = new Error("Permission denied (publickey)");
        if (mode === "throw") throw error;
        return {
          ready: mode === "ready" ? Promise.reject(error) : Promise.resolve(),
          closed: mode === "closed" ? Promise.reject(error) : Promise.resolve(),
          close() {},
        };
      },
    });
    try {
      loop.start();
      let timer = await fx.next();
      // A successful ACK resets failures, so a later closure starts at the initial window.
      for (const delay of mode === "closed"
        ? [30_000, 30_000]
        : [30_000, 60_000, 120_000, 240_000, 300_000, 300_000]) {
        expect(timer.delay).toBe(delay);
        timer.fire();
        timer = await fx.next();
      }
      const before = attempts;
      await loop.stop();
      expect(timer.cancelled).toBe(true);
      loop.start(); // Reconnect retires the old runtime and starts a new loop.
      timer = await fx.next();
      expect(attempts).toBe(before + 1);
      expect(timer.delay).toBe(30_000);
    } finally {
      await loop.stop();
    }
  });

test("SSH subscription success resets auth history; network failures keep their interval", async () => {
  const fx = schedulerFixture();
  const closed = Promise.withResolvers<void>();
  const acknowledged = Promise.withResolvers<void>();
  let successful = false;
  const loop = createEventSubscriptionLoop({
    scheduler: fx.scheduler,
    random: () => 1,
    subscribe: (): EventSubscription => {
      if (!successful) throw new Error("agent refused operation");
      return { ready: Promise.resolve(), closed: closed.promise, close() {} };
    },
    onReady: () => acknowledged.resolve(),
  });
  try {
    loop.start();
    (await fx.next()).fire();
    const second = await fx.next();
    expect(second.delay).toBe(60_000);
    successful = true;
    second.fire();
    await acknowledged.promise;
    successful = false;
    closed.reject(new Error("connection reset by peer"));
    const network = await fx.next();
    expect(network.delay).toBe(2_000);
    network.fire();
    expect((await fx.next()).delay).toBe(30_000);
  } finally {
    await loop.stop();
  }
});
