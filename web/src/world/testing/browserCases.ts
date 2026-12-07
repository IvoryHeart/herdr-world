export const hostFilterCases: {
  width: number;
  height?: number;
  operation: string;
  view: string;
}[] = [
  ...[
    { width: 390, height: 844 },
    { width: 1512, height: 982 },
    { width: 1280, height: 1440 },
    { width: 2560, height: 1440 },
    { width: 1440, height: 2560 },
  ].map((viewport) => ({
    ...viewport,
    operation: "desk-reveal",
    view: "desk",
  })),
  ...[1440, 390].flatMap((width) => [
    ...[
      "pending-inspector-scope",
      "pending-inspector-unmount",
      "pending-inspector-timeout",
      "pending-inspector-delayed",
    ].map((operation) => ({ width, operation, view: "spaces" })),
    { width, operation: "spaces-navigator", view: "spaces" },
    { width, operation: "zen-rail-navigator", view: "spaces" },
    // The keyboard reaches the desktop rail; a phone has no rail.
    ...(width > 720
      ? [{ width, operation: "zen-rail-keyboard", view: "spaces" }]
      : []),
    { width, operation: "spaces-notifications", view: "spaces" },
    { width, operation: "bare-navigator", view: "town" },
    // Idle agents rest in the lounge, the fixture's only motion. A phone's
    // home view reaches it only when the screen fits the town center and the
    // whole first building (townSceneCamera's frameHome), so the phone case
    // runs on a tall phone rather than at that framing's edge.
    width === 390
      ? { width, height: 1200, operation: "town-idle", view: "town" }
      : { width, operation: "town-idle", view: "town" },
    { width, operation: "town-idle-draws", view: "town" },
  ]),
  ...[1440, 390].flatMap((width) =>
    // Town's room tap only zooms (it never opens an Inspector), so the
    // workspace-to-Files check runs through Board.
    ["board"].map((view) => ({
      width,
      operation: "room",
      view,
    })),
  ),
  ...[1440, 390].flatMap((width) =>
    [
      "filters",
      "cold-host",
      "navigator",
      "empty-filter",
      "actions",
      "watches",
      "watch-unavailable",
      "spaces",
      "hidden-spaces",
      "hidden-selection",
      "global-creation",
      "global-creation-retry",
      "file-download-error",
      "context-menu-pull-failure",
      "file-mutation-interruption",
      "file-delete-retirement",
      "file-upload-retirement",
      "global-creation-retirement",
      "notifications",
      "shortcut",
      "focus-tab",
      "worktree",
      "worktree-files",
      "worktree-changes",
      "worktree-resource-rejection",
      "worktree-resource-cold",
      "worktree-resource-timeout",
    ].map((operation) => ({ width, operation, view: "board" })),
  ),
  ...[
    "open-all",
    "filtered-open-all",
    "arrangement-focus",
    "arrangement-retirement",
    "close-all",
  ].map((operation) => ({ width: 1440, operation, view: "board" })),
  // Hosts in a phone's corner view menu, upright and on a short landscape
  // phone, where the menu scrolls. Headless Chrome's page is shorter than its
  // window (640×350 leaves about 263 px), stricter than a landscape phone.
  ...[
    { width: 390, height: 844 },
    { width: 640, height: 350 },
  ].map((viewport) => ({
    ...viewport,
    operation: "phone-hosts-menu",
    view: "town",
  })),
  { width: 1440, operation: "town-walk-anchor", view: "town" },
  { width: 1440, operation: "cold-master", view: "town" },
  { width: 1440, operation: "cold-master", view: "board" },
  { width: 1440, operation: "cold-master-connect", view: "town" },
  ...[1440, 390].flatMap((width) =>
    ["town"].flatMap((view) =>
      [
        "actions",
        "cold-host",
        "navigator",
        "watches",
        "hidden-spaces",
        "hidden-selection",
        "global-creation",
        "global-creation-retirement",
        "notifications",
        "worktree",
        "spaces",
        "shortcut",
        "focus-tab",
      ].map((operation) => ({ width, operation, view })),
    ),
  ),
  ...["town", "board"].flatMap((view) =>
    ["open-all", "filtered-open-all", "compact-arrangement", "close-all"].map(
      (operation) => ({ width: 390, operation, view }),
    ),
  ),
];

export const hostFilterGroups = [
  "visibility",
  "navigation",
  "actions",
  "creation",
  "resources",
  "arrangement",
  "pending",
  "timeouts",
  "cold",
  "inspector-timeout",
] as const;
export type HostFilterGroup = (typeof hostFilterGroups)[number];
export type HostFilterCase = (typeof hostFilterCases)[number];

export function hostFilterGroup({
  operation,
}: HostFilterCase): HostFilterGroup {
  if (
    operation === "worktree-resource-cold" ||
    operation.startsWith("cold-master")
  )
    return "cold";
  if (operation === "pending-inspector-timeout") return "inspector-timeout";
  if (operation === "worktree-resource-timeout") return "timeouts";
  if (operation.startsWith("pending-inspector")) return "pending";
  if (
    [
      "open-all",
      "filtered-open-all",
      "compact-arrangement",
      "close-all",
      "arrangement-focus",
      "arrangement-retirement",
    ].includes(operation)
  )
    return "arrangement";
  if (
    operation.startsWith("worktree") ||
    operation.startsWith("file-") ||
    operation.startsWith("context-menu-")
  )
    return "resources";
  if (operation.startsWith("global-creation")) return "creation";
  if (
    [
      "navigator",
      "bare-navigator",
      "spaces-navigator",
      "zen-rail-navigator",
      "zen-rail-keyboard",
      "spaces-notifications",
      "shortcut",
      "focus-tab",
    ].includes(operation)
  )
    return "navigation";
  if (
    [
      "actions",
      "watches",
      "watch-unavailable",
      "cold-host",
      "notifications",
    ].includes(operation)
  )
    return "actions";
  return "visibility";
}

export const productionContextGroups = [
  "uncertain",
  "board",
  "town",
  "animated",
] as const;
export type ProductionContextGroup = (typeof productionContextGroups)[number];
export const productionContextCases = [
  { view: "uncertain", entry: "typing" },
  { view: "uncertain", entry: "fallback" },
  { view: "uncertain", entry: "popup" },
  { view: "board", entry: "" },
  { view: "town", entry: "" },
  { view: "board", entry: "maximum-scale" },
  { view: "town", entry: "maximum-scale" },
  { view: "town", entry: "animated" },
].flatMap((item) => [1440, 390].map((width) => ({ ...item, width })));
export function productionContextGroup({
  view,
  entry,
}: (typeof productionContextCases)[number]): ProductionContextGroup {
  return entry === "animated" ? "animated" : (view as ProductionContextGroup);
}
