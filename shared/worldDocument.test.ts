import { expect, test } from "bun:test";
import {
  DOCUMENT_PATH_LIMIT,
  documentFolderAllowed,
  documentPath,
  documentPlace,
  documentRelativePath,
} from "./worldDocument";

test("a document path is absolute, with dots resolved and one separator", () => {
  expect(documentPath("/example//harbour/./a/../plan.md")).toEqual({
    path: "/example/harbour/plan.md",
    key: "/example/harbour/plan.md",
    depth: 3,
  });
  expect(documentPath("c:\\Work\\Harbour\\Plan.md")).toEqual({
    path: "C:/Work/Harbour/Plan.md",
    key: "c:/work/harbour/plan.md",
    depth: 3,
  });
  expect(documentPath("/../..")?.path).toBe("/");
  for (const bad of [
    "",
    "plan.md",
    "./plan.md",
    "/example/a\0b",
    `/${"a".repeat(DOCUMENT_PATH_LIMIT)}`,
  ])
    expect(documentPath(bad)).toBeNull();
});

const rooms = [
  { workspace_id: "w1", cwd: "/example/harbour" },
  { workspace_id: "w2", cwd: "/example/harbour/docs" },
  { workspace_id: "w3", cwd: "/home/example" },
  { workspace_id: "w4", cwd: "C:\\Work\\Lighthouse" },
];
const agents = [
  { workspace_id: "w3", cwd: "/", foreground_cwd: "/srv/example/scratch" },
  { workspace_id: "w3", cwd: "/Users/example" },
  { workspace_id: "w3", cwd: "/root" },
];

test("a document comes only from inside a room's or an agent's folder", () => {
  expect(documentPlace("/example/harbour/plan.md", rooms, agents)).toEqual({
    path: "/example/harbour/plan.md",
    workspace_id: "w1",
    folder: "/example/harbour",
  });
  expect(
    documentPlace("/srv/example/scratch/out/report.pdf", rooms, agents),
  ).toMatchObject({ workspace_id: "w3", folder: "/srv/example/scratch" });
  expect(
    documentPlace("c:/work/lighthouse/notes.md", rooms, agents),
  ).toMatchObject({ workspace_id: "w4", path: "C:/work/lighthouse/notes.md" });
  for (const outside of [
    "/example/harbour",
    "/example/harbour-other/a.md",
    "/example/harbour/../secret.md",
    "/etc/passwd",
    "/home/example/.ssh/id_example",
    "/Users/example/notes.md",
    "/root/notes.md",
    "relative.md",
  ])
    expect(documentPlace(outside, rooms, agents)).toBeNull();
  // A room without an ID names nowhere to read it through.
  expect(
    documentPlace("/example/x/a.md", [{ cwd: "/example/x" }], []),
  ).toBeNull();
});

test("the caller's room is chosen first, then a room, then an agent's room", () => {
  const path = "/example/harbour/docs/plan.md";
  expect(documentPlace(path, rooms, agents)?.workspace_id).toBe("w1");
  expect(documentPlace(path, rooms, agents, "w2")?.workspace_id).toBe("w2");
  expect(
    documentPlace(
      path,
      [{ workspace_id: "w1", cwd: "/example/harbour" }],
      [{ workspace_id: "w9", cwd: "/example/harbour/docs" }],
    )?.workspace_id,
  ).toBe("w1");
  expect(
    documentPlace(
      path,
      [{ workspace_id: "w1", cwd: "/example/harbour" }],
      [{ workspace_id: "w9", cwd: "/example/harbour/docs" }],
      "w9",
    )?.workspace_id,
  ).toBe("w9");
});

test("a host read takes only a folder World shows for that room", () => {
  expect(documentFolderAllowed("/example/harbour", "w1", rooms, agents)).toBe(
    true,
  );
  expect(
    documentFolderAllowed("/srv/example/scratch/", "w3", rooms, agents),
  ).toBe(true);
  expect(documentFolderAllowed("c:/work/lighthouse", "w4", rooms, agents)).toBe(
    true,
  );
  for (const [folder, room] of [
    ["/example/harbour", "w2"],
    ["/example", "w1"],
    ["/example/harbour/sub", "w1"],
    ["/home/example", "w3"],
    ["/", "w3"],
    ["relative", "w1"],
  ] as const)
    expect(documentFolderAllowed(folder, room, rooms, agents)).toBe(false);
});

test("a document is read relative to the folder that allows it", () => {
  expect(
    documentRelativePath("/example/harbour/docs/plan.md", "/example/harbour"),
  ).toBe("docs/plan.md");
  expect(
    documentRelativePath("C:/Work/Lighthouse/a.md", "c:\\Work\\Lighthouse"),
  ).toBe("a.md");
  expect(
    documentRelativePath("/example/other/plan.md", "/example/harbour"),
  ).toBeNull();
  expect(
    documentRelativePath("/example/harbour", "/example/harbour"),
  ).toBeNull();
});
