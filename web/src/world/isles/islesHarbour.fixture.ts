import type { ShipyardLane } from "../shipyard/shipyardLanes";

/**
 * A synthetic Shipyard lane for example-org/project-<n>: main's one Build
 * run passing or failing, `waiting` merged pull requests from #100, one
 * release. Tests of the World view's harbour and delivery.
 */
export function shipyardLane(
  n: number,
  beacon = "pass",
  waiting = 0,
): ShipyardLane {
  return {
    repo: `example-org/project-${n}`,
    color: "#4f7cc9",
    view: {
      status: "open",
      repo: `example-org/project-${n}`,
      stale: false,
      detail: "",
      lastSuccessAt: 0,
      refreshing: false,
      main: {
        beacon,
        words: `main ${beacon}`,
        sha: "abcdef1234567",
        url: "https://example.com",
        workflows: [
          {
            name: "Build",
            status: "completed",
            conclusion: beacon === "fail" ? "failure" : "success",
          },
        ],
        note: null,
      },
      cargo: {
        count: `${waiting} waiting`,
        pullRequests: Array.from({ length: waiting }, (_, k) => ({
          number: 100 + k,
          title: `Change ${k}`,
          mergedAt: 0,
          mergeSha: "abc",
          url: "https://example.com",
        })),
        commits: null,
        note: null,
        since: null,
        pullRequestsUrl: "https://example.com",
        compareUrl: null,
      },
      ships: [
        {
          release: { id: n, tag: `v0.${n}.0`, channel: "stable" },
          baseline: true,
          running: [],
        },
      ],
      shipsNote: null,
      running: [],
      runningNote: null,
    },
  } as unknown as ShipyardLane;
}
