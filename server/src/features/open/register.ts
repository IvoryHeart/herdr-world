import {
  worldOpenLink,
  type WorldOpenTarget,
} from "../../../../shared/worldOpen";
import { getLanIPs, isAnyHost } from "../../config/server-config";
import { artefactsKey } from "../artefacts/register";
import { defineFeature, featureKey } from "../contract";
import { memoryKey } from "../memory/register";
import { presenceKey } from "../presence/register";
import { terminalAttach, type TerminalAttach } from "./attach";
import type { OpenSources } from "./resolve";
import { openVerbs } from "./verbs";

/** What `open` delivered: how many browser pages it reached, of how many. */
export type OpenDelivery = { sessions: number; of: number };

export type WorldOpenService = {
  sources: OpenSources;
  /** The link to the target on this World (no login token). */
  link(target: WorldOpenTarget): string;
  /**
   * The same link at each address another device on this network can use;
   * none when World listens on this computer only or has a public origin.
   */
  networkLinks(target: WorldOpenTarget): string[];
  /**
   * Show the target in the browser page the owner used last (presence), or
   * in the newest page when none has seen them yet; `all` shows it in every
   * page.
   */
  deliver(target: WorldOpenTarget, all: boolean): OpenDelivery;
  /** How another terminal shows the target's; null when none can. */
  attach(target: WorldOpenTarget): Promise<TerminalAttach | null>;
  /** How many World browser pages are open. */
  pages(): number;
};

/** World's browser origin, as `herdr-world url` prints it without a token. */
export function worldOrigin(
  config: {
    host?: string;
    port?: number;
    tls?: unknown;
    publicOrigin?: string;
  },
  listening: number | null,
) {
  if (config.publicOrigin) return config.publicOrigin;
  const port = listening ?? config.port;
  if (!config.host || !port) return "";
  const any = ["0.0.0.0", "::", "[::]", ""].includes(config.host);
  const host = any
    ? "localhost"
    : config.host.includes(":") && !config.host.startsWith("[")
      ? `[${config.host}]`
      : config.host;
  return `${config.tls ? "https" : "http"}://${host}:${port}`;
}

/**
 * The newest-seen page, else the newest connected one (the set keeps
 * connection order), else none.
 * @internal Exported for its unit tests.
 */
export function latestPage<T extends object>(
  pages: Iterable<T>,
  lastSeen: (page: T) => number | undefined,
): T | undefined {
  let best: T | undefined;
  let bestSeen = -Infinity;
  let newest: T | undefined;
  for (const page of pages) {
    newest = page;
    const seen = lastSeen(page);
    if (seen !== undefined && seen >= bestSeen) {
      best = page;
      bestSeen = seen;
    }
  }
  return best ?? newest;
}

export const openKey = featureKey<WorldOpenService>("open");
export const feature = defineFeature({
  id: openKey,
  capability: "world-surfaces/shell-navigation",
  requires: [presenceKey, memoryKey, artefactsKey],
  verbs: openVerbs,
  create(kernel, get) {
    const presence = get(presenceKey);
    const memory = get(memoryKey);
    const shelf = get(artefactsKey);
    let port: number | null = null;
    return {
      api: {
        sources: {
          snapshot: () => kernel.observations.worldSnapshots.snapshot(),
          ask: (id) => kernel.storage.ledger().ask(id),
          async library(connectionId, generation) {
            const [catalog, made] = await Promise.all([
              memory
                .call("list", {
                  connection_id: connectionId,
                  connection_generation: generation,
                })
                .then(
                  (value) =>
                    (value as { entries?: { id: string; path: string }[] })
                      .entries ?? [],
                  () => [],
                ),
              shelf.list(connectionId, generation).then(
                (value) => value.artefacts,
                () => [],
              ),
            ]);
            return { memory: catalog, artefacts: made };
          },
        },
        link: (target) =>
          worldOpenLink(worldOrigin(kernel.config, port), target),
        networkLinks: (target) =>
          kernel.config.publicOrigin || !isAnyHost(kernel.config.host ?? "")
            ? []
            : getLanIPs().map((host) =>
                worldOpenLink(
                  worldOrigin({ ...kernel.config, host }, port),
                  target,
                ),
              ),
        deliver(target, all) {
          const pages = [...kernel.clients];
          const chosen = all
            ? pages
            : [latestPage(pages, (page) => presence.lastSeen(page))].filter(
                (page) => page !== undefined,
              );
          const line = JSON.stringify({
            control: { type: "world_open", target },
          });
          let sessions = 0;
          for (const page of chosen)
            if (kernel.send(page, line, "world open")) sessions++;
          return { sessions, of: pages.length };
        },
        async attach(target) {
          if (target.kind !== "agent") return null;
          const { findHerdrBinary } = await import("../../herdr/bootstrap");
          return terminalAttach(
            target,
            kernel.profiles
              .list()
              .find((one) => one.id === target.connection_id),
            {
              platform: process.platform,
              herdr: findHerdrBinary() ?? "herdr",
            },
          );
        },
        pages: () => [...kernel.clients].length,
      },
      rpc: {},
      listening: (listened) => {
        port = listened;
      },
    };
  },
});
