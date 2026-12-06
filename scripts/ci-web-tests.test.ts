import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { webShardBatches } from "./ci-web-tests";
import { webBrowserSuites } from "./world-browser-suites";

test("both web runners retain every selected file exactly once", () => {
  const ordinary = [
    "web/src/a.test.ts",
    "web/src/b.test.ts",
    "web/src/c.test.ts",
  ];
  for (const files of [ordinary, ordinary.slice(0, 1), []]) {
    const shards = ["1/2", "2/2"].map((shard) => webShardBatches(files, shard));
    expect(
      shards
        .flat()
        .flatMap((batch) => batch.files)
        .sort(),
    ).toEqual([...files].sort());
    for (const batches of shards)
      expect(batches.every((batch) => batch.files.length > 0)).toBe(true);
    if (files.length > 1)
      expect(shards.every((batches) => batches.length > 0)).toBe(true);
  }
  for (const shard of ["0/2", "3/2", "1/3", "1/2junk"])
    expect(() => webShardBatches([], shard)).toThrow("Invalid web shard");
});

test("the split uiScale tables keep every former case once and add the phone Menu case", () => {
  const tables = webBrowserSuites.filter((file) =>
    /^web\/src\/uiScale\.\w+\.browser\.test\.ts$/.test(file),
  );
  expect(tables).toHaveLength(7);
  const rows = tables.flatMap((file) =>
    [
      ...readFileSync(file, "utf8").matchAll(
        /^\s*\[(\d+), ([\d.]+), "(\w+)", (\d+), (\d+)\],$/gm,
      ),
    ].map(([row]) => row.trim()),
  );
  // The former single table's 41 rows, plus the Menu drags' own case.
  const expected = [
    [1300, 1, "uiScale", 800, 100],
    [500, 1.25, "uiScale", 800, 100],
    [1300, 1, "paneJump", 800, 100],
    [390, 1, "paneJump", 800, 100],
    [390, 1, "updateNotification", 844, 100],
    [1512, 1, "updateNotification", 982, 100],
    [1280, 1, "updateNotification", 1440, 100],
    [2560, 1, "updateNotification", 1440, 100],
    [1440, 1, "updateNotification", 2560, 100],
    [1300, 1, "taskPush", 800, 100],
    [390, 1, "taskPush", 800, 100],
    [1300, 1, "connectionProfiles", 800, 100],
    [390, 1, "connectionProfiles", 800, 100],
    [390, 1, "connectionProfiles", 844, 100],
    [1512, 1, "connectionProfiles", 982, 100],
    [1280, 1, "connectionProfiles", 1440, 100],
    [2560, 1, "connectionProfiles", 1440, 100],
    [1440, 1, "connectionProfiles", 2560, 100],
    [1300, 1, "configuration", 800, 100],
    [390, 1.25, "configuration", 800, 100],
    [320, 1.5, "configuration", 800, 100],
    [320, 1.5, "configuration", 800, 150],
    [740, 1, "configuration", 360, 100],
    [1300, 1, "terminalLoading", 800, 100],
    [1300, 1, "terminalHiddenAttach", 800, 100],
    [1512, 1, "terminalKeyboard", 982, 100],
    [390, 1, "terminalKeyboard", 844, 100],
    [1300, 1, "terminalLinks", 800, 100],
    [500, 1.25, "terminalLinks", 800, 100],
    [390, 1, "terminalLinks", 800, 100],
    [320, 1.5, "terminalLinks", 800, 100],
    [1512, 1, "terminalLinksTown", 982, 100],
    [1280, 1, "terminalLinksTown", 1440, 100],
    [390, 1, "terminalLinksTown", 844, 100],
    [2560, 1, "terminalLinksBoard", 1440, 100],
    [1440, 1, "terminalLinksBoard", 2560, 100],
    [390, 1, "terminalLinksBoard", 844, 100],
    [1300, 1, "terminalLinkProvider", 800, 100],
    [1300, 1, "diffViewer", 800, 100],
    [390, 1, "diffViewer", 800, 100],
    [390, 1, "systemBack", 800, 100],
    [390, 1.25, "configurationMenu", 800, 100],
  ].map(
    ([width, dpr, fixture, height, scale]) =>
      `[${width}, ${dpr}, "${fixture}", ${height}, ${scale}],`,
  );
  expect(rows.toSorted()).toEqual(expected.toSorted());
});
