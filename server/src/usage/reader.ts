import { Worker } from "node:worker_threads";
import type { CollectorOptions, HostUsage } from "./collector";
import { usageHostProgram } from "./program";
import { validateHostUsage } from "./validation";

type Ports = {
  worker?(program: string): Worker;
};
type Channel = {
  send(value: string): Promise<void>;
  stop(): Promise<void>;
  failed: boolean;
};

/**
 * This computer's usage: one private parser cache in a Worker, owned by one
 * runtime generation. A remote host is read by RemoteUsageReader instead.
 */
export class UsageReader {
  #channel?: Channel;
  #pending?: {
    id: number;
    resolve(value: HostUsage): void;
    reject(error: Error): void;
  };
  #serial = 0;
  #closed = false;
  #queue: Promise<unknown> = Promise.resolve();
  constructor(private ports: Ports = {}) {}

  #start() {
    const fail = () => {
      if (channel.failed) return;
      channel.failed = true;
      const pending = this.#pending;
      this.#pending = undefined;
      // Failure owns teardown even while idle; rejection follows the exit receipt.
      const reject = () => pending?.reject(new Error("Usage reader failed"));
      void channel.stop().then(reject, reject);
    };
    const receive = (message: any) => {
      if (
        !this.#pending ||
        message?.id !== this.#pending.id ||
        message.error ||
        !message.value
      ) {
        fail();
        return;
      }
      try {
        const value = validateHostUsage(message.value),
          pending = this.#pending;
        this.#pending = undefined;
        pending.resolve(value);
      } catch {
        fail();
      }
    };
    const program = usageHostProgram(undefined, "worker");
    const worker =
      this.ports.worker?.(program) ??
      new Worker(
        new URL(`data:text/javascript,${encodeURIComponent(program)}`),
      );
    worker.on("message", receive);
    worker.on("error", fail);
    worker.on("exit", fail);
    let stopped: Promise<void> | undefined;
    const channel: Channel = {
      failed: false,
      send: async (value) => {
        worker.postMessage(JSON.parse(value));
      },
      stop: () =>
        (stopped ??= (async () => {
          await worker.terminate();
          worker.removeAllListeners();
        })()),
    };
    this.#channel = channel;
    return channel;
  }

  read(options: CollectorOptions, signal: AbortSignal): Promise<HostUsage> {
    const work = this.#queue.then(async () => {
      signal.throwIfAborted();
      if (this.#closed) throw new Error("Usage reader closed");
      if (this.#channel?.failed) {
        await this.#channel.stop();
        this.#channel = undefined;
      }
      const id = ++this.#serial;
      const request = JSON.stringify({ id, options }) + "\n";
      if (Buffer.byteLength(request) > 256 * 1024)
        throw new Error("Usage request limit");
      const channel = this.#channel ?? this.#start();
      const result = new Promise<HostUsage>((resolve, reject) => {
        this.#pending = { id, resolve, reject };
      });
      const abort = () =>
        this.#pending?.reject(new Error("Usage reader cancelled"));
      signal.addEventListener("abort", abort, { once: true });
      try {
        if (signal.aborted) abort();
        // Join send failure to the response promise before waiting on either.
        void channel.send(request).catch(() => {
          if (this.#pending?.id === id)
            this.#pending.reject(new Error("Usage request failed"));
        });
        return await result;
      } catch (error) {
        await channel.stop();
        if (this.#channel === channel) this.#channel = undefined;
        throw error;
      } finally {
        signal.removeEventListener("abort", abort);
        this.#pending = undefined;
      }
    });
    this.#queue = work.catch(() => {});
    return work;
  }

  async close() {
    this.#closed = true;
    this.#pending?.reject(new Error("Usage reader cancelled"));
    await this.#channel?.stop();
    this.#channel = undefined;
    await this.#queue;
  }
}
