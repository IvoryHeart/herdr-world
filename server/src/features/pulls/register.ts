import {
  PULL_REQUEST_BAY_LABELS,
  PULL_REQUEST_BAYS,
  type PullRequestBay,
  type WorldSourcesSnapshot,
  type WorldSourceState,
} from "../../../../shared/worldSources";
import { defineFeature, featureKey } from "../contract";
import { pullsVerbs } from "./verbs";

export type OpenPull = {
  number: number;
  title: string;
  url: string;
  author: string | null;
  /** World's bay for it and why (shared/worldSources.ts pullRequestBay). */
  bay: PullRequestBay;
  why: string;
  /** The bay rests on stale, partial or unread detail. */
  unknown: boolean;
  updated_at: number;
};
export type OpenPulls = {
  observed_at: number;
  /** World is still asking GitHub; read again shortly. */
  refreshing: boolean;
  github: { state: WorldSourceState; detail: string } | null;
  /** World's bays in their order, with their names. */
  bays: { id: PullRequestBay; label: string }[];
  /** In World's order: the project with the newest open pull request first. */
  projects: { repo: string; open: number; pulls: OpenPull[] }[];
};

/**
 * The open pull requests as every view shows them: World's published items,
 * their bays and the published project order, picked and never worked out
 * again.
 * @internal Exported for its unit tests.
 */
export function openPulls(sources: WorldSourcesSnapshot): OpenPulls {
  const github = sources.sources.find((source) => source.id === "github");
  return {
    observed_at: sources.observedAt,
    refreshing: sources.refreshing,
    github: github ? { state: github.state, detail: github.detail } : null,
    bays: PULL_REQUEST_BAYS.map((id) => ({
      id,
      label: PULL_REQUEST_BAY_LABELS[id],
    })),
    projects: (sources.pullRequestProjects ?? []).map(({ repo, open }) => ({
      repo,
      open,
      pulls: sources.items
        .filter((item) => item.bay && (item.repo ?? item.ref) === repo)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((item) => ({
          number: item.number ?? 0,
          title: item.title,
          url: item.url,
          author: item.author ?? null,
          bay: item.bay!.name,
          why: item.bay!.why,
          unknown: item.bay!.unknown,
          updated_at: item.updatedAt,
        })),
    })),
  };
}

export const pullsKey = featureKey<{ open(): Promise<OpenPulls> }>("pulls");
export const feature = defineFeature({
  id: pullsKey,
  capability: "world-shipyard",
  requires: [],
  verbs: pullsVerbs,
  create(kernel) {
    return {
      api: {
        // The read the browser makes: World's cached answer, refreshed at
        // most as often as its GitHub source allows.
        open: async () => openPulls(await kernel.sources().snapshot()),
      },
      rpc: {},
    };
  },
});
