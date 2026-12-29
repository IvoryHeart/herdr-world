import { remoteUsageFolders } from "./folders";
import { createHash } from "node:crypto";
import { posix } from "node:path";
import {
  collectHarnessUsage,
  type CollectorCache,
  type CollectorOptions,
  type HostUsage,
} from "./collector";
import { createUsageProjection } from "./projection";
import { readAccountLimits, type AccountPorts } from "./account";
import { hostAccountRequest } from "./host-account";
import { boundedUsageDecompress } from "./program";
import { validateHostUsage } from "./validation";
import {
  readUsageHostFacts,
  usageHostFs,
  type UsageHost,
  type UsageHostFacts,
} from "./host-fs";

/**
 * A remote host's usage, read in World through the host's runtime
 * (host-fs.ts), so the host runs nothing World ships (#1734). The parser
 * cache is World's, one per runtime generation, like the local Worker's.
 *
 * Limits are this host's own: the account request uses this host's login
 * and the logs are this host's, never another host's or this computer's.
 * The host makes that request itself (host-account.ts); World makes it only
 * where the host has no `curl`.
 */
export class RemoteUsageReader {
  #cache?: CollectorCache;
  #facts?: Promise<UsageHostFacts>;
  #closed = false;
  #queue: Promise<unknown> = Promise.resolve();
  constructor(
    private host: UsageHost,
    private ports: { fetch?: AccountPorts["fetch"] } = {},
  ) {}

  read(options: CollectorOptions, signal: AbortSignal): Promise<HostUsage> {
    const work = this.#queue.then(async () => {
      signal.throwIfAborted();
      if (this.#closed) throw new Error("Usage reader closed");
      if (this.host.windows)
        throw new Error("Usage is not read on Windows hosts");
      const facts = await (this.#facts ??= readUsageHostFacts(
        this.host,
        signal,
      )).catch((error) => {
        this.#facts = undefined;
        throw error;
      });
      const fs = usageHostFs(this.host, facts, signal);
      // Taken for this read; kept only when the read completes.
      const cache = this.#cache ?? { files: new Map(), sessions: new Map() };
      this.#cache = undefined;
      const fetch =
        this.ports.fetch ??
        ((url, init) =>
          globalThis.fetch(url, init) as ReturnType<
            NonNullable<AccountPorts["fetch"]>
          >);
      const account: AccountPorts = {
        fs,
        env: facts.env,
        join: posix.join,
        platform: facts.platform,
        // The host asks with its own login; World's fetch only without curl.
        hostRequest: (request) =>
          hostAccountRequest(this.host, request, signal),
        fetch,
        // The read's own deadline and cancellation bound each request.
        deadline: () => signal,
        ...(facts.platform === "darwin"
          ? {
              keychain: async (service: string) => {
                signal.throwIfAborted();
                const result = await this.host.exec(
                  [
                    "/usr/bin/security",
                    "find-generic-password",
                    "-s",
                    service,
                    "-w",
                  ],
                  5_000,
                );
                return result.code === 0
                  ? result.stdout.toString("utf8").trim() || null
                  : null;
              },
            }
          : {}),
      };
      const result = await collectHarnessUsage(
        options,
        createUsageProjection,
        {
          fs,
          home: facts.home,
          env: facts.env,
          join: posix.join,
          resolve: (path) => posix.resolve(facts.home, path),
          hash: (value) => createHash("sha256").update(value).digest("hex"),
          decompress: boundedUsageDecompress,
          folders: ({ hostId, agentRoots }) =>
            remoteUsageFolders(this.host, { ...facts, hostId, agentRoots }),
          account: (harness, root, now, isDefault) =>
            readAccountLimits(harness, root, { ...account, isDefault }, now),
          prepare: fs.prepare,
          streamSamples: true,
          statusLine: false,
        },
        cache,
      );
      signal.throwIfAborted();
      // The same wire check as a Worker's answer: numbers and digests only.
      const value = validateHostUsage(JSON.parse(JSON.stringify(result)));
      if (!this.#closed) this.#cache = cache;
      return value;
    });
    this.#queue = work.catch(() => {});
    return work;
  }

  async close() {
    this.#closed = true;
    this.#cache = undefined;
    await this.#queue;
  }
}
