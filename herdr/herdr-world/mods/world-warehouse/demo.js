// Made-up repositories for "See an example". None of it is real.
const DAY = 86_400_000;
const url = "https://example.com/";

export function demoWarehouse(now) {
  const merged = (number, title, days) => ({
    number,
    title,
    mergedAt: now - days * DAY,
    url,
  });
  const release = (tag, days, channel = "stable") => ({
    id: tag,
    tag,
    channel,
    publishedAt: now - days * DAY,
    url,
  });
  const project = (repo, health, pullRequests, items) => ({
    repo,
    state: "fresh",
    data: {
      main: { health, url },
      releases: { items },
      waiting: {
        state: "ready",
        baseline: { tag: items[0].tag },
        pullRequests,
        complete: true,
        compareUrl: url,
      },
    },
  });
  return {
    projects: [
      project(
        "example-org/garden-planner",
        "pass",
        [
          merged(128, "Seed calendar for cold frames", 0.2),
          merged(126, "Frost warnings on the week view", 0.9),
          merged(125, "Remember the last garden you opened", 1.4),
          merged(121, "Print a sowing plan", 3),
        ],
        [release("v2.4.0", 6), release("v2.3.1", 19), release("v2.3.0", 27)],
      ),
      project(
        "example-org/recipe-box",
        "fail",
        [
          merged(64, "Import a recipe from a photo", 0.5),
          merged(61, "Keep the units a recipe was written in", 2),
        ],
        [release("v1.9.0-rc.1", 4, "prerelease"), release("v1.8.2", 33)],
      ),
    ],
    list: {
      instances: {
        items: [
          {
            id: "a",
            version: "2.4.0",
            port: 9100,
            kind: "installed",
            state: "fresh",
            startedAt: now - 2 * DAY,
          },
          {
            id: "b",
            version: "dev",
            port: 9101,
            kind: "source",
            state: "fresh",
            startedAt: now - DAY / 12,
          },
        ],
      },
    },
  };
}
