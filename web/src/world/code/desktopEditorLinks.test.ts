import { expect, test } from "bun:test";
import {
  DESKTOP_ALIAS_LIMIT,
  desktopEditorHref,
  desktopRoute,
  pageOnWorldComputer,
  parseDesktopEditorPrefs,
  WORLD_COMPUTER,
} from "./desktopEditorLinks";

const local = new Set(["local", "core-local"]);
const aliases = {
  [WORLD_COMPUTER]: { alias: "worldbox", label: "World's computer" },
  "ssh-devbox": { alias: "dev@devbox.example", label: "devbox" },
};

test("a page at localhost opens World's own files as local files", () => {
  const route = desktopRoute("core-local", {
    localConnections: local,
    pageOnWorldComputer: true,
    aliases: {},
  });
  expect(route).toEqual({ kind: "file", hostKey: WORLD_COMPUTER });
  expect(
    desktopEditorHref(
      "vscode",
      { path: "/srv/example/api/a.ts", line: 12 },
      route,
    ),
  ).toBe("vscode://file/srv/example/api/a.ts:12");
  expect(
    desktopEditorHref("vscode", { path: "/srv/example/my app/a:b.ts" }, route),
  ).toBe("vscode://file/srv/example/my%20app/a%3Ab.ts");
});

test("another device reaches World's computer by the alias it keeps for it", () => {
  const where = { localConnections: local, pageOnWorldComputer: false };
  expect(desktopRoute("local", { ...where, aliases: {} })).toEqual({
    kind: "alias-needed",
    hostKey: WORLD_COMPUTER,
  });
  // Every connection on World's computer shares one alias.
  const route = desktopRoute("core-local", { ...where, aliases });
  expect(route).toEqual({
    kind: "ssh",
    alias: "worldbox",
    hostKey: WORLD_COMPUTER,
  });
  expect(
    desktopEditorHref(
      "vscode",
      { path: "/srv/example/api/a.ts", line: 3 },
      route,
    ),
  ).toBe("vscode://vscode-remote/ssh-remote+worldbox/srv/example/api/a.ts:3");
});

test("an SSH host's files need the device's alias for that host, even at localhost", () => {
  const route = desktopRoute("ssh-devbox", {
    localConnections: local,
    pageOnWorldComputer: true,
    aliases,
  });
  expect(route).toEqual({
    kind: "ssh",
    alias: "dev@devbox.example",
    hostKey: "ssh-devbox",
  });
  expect(desktopEditorHref("vscode", { path: "/srv/example/app" }, route)).toBe(
    "vscode://vscode-remote/ssh-remote+dev@devbox.example/srv/example/app",
  );
  expect(
    desktopRoute("ssh-other", {
      localConnections: local,
      pageOnWorldComputer: true,
      aliases,
    }),
  ).toEqual({ kind: "alias-needed", hostKey: "ssh-other" });
});

test("no link without an alias, for a relative path, or a bad line", () => {
  const file = { kind: "file", hostKey: WORLD_COMPUTER } as const;
  expect(
    desktopEditorHref(
      "vscode",
      { path: "/a.ts" },
      {
        kind: "alias-needed",
        hostKey: "x",
      },
    ),
  ).toBeNull();
  expect(desktopEditorHref("vscode", { path: "src/a.ts" }, file)).toBeNull();
  expect(desktopEditorHref("vscode", { path: "/a\n.ts" }, file)).toBeNull();
  expect(desktopEditorHref("vscode", { path: "/a.ts", line: 0 }, file)).toBe(
    "vscode://file/a.ts",
  );
  expect(
    desktopEditorHref(
      "vscode",
      { path: "/a.ts" },
      {
        kind: "ssh",
        alias: "-oProxyCommand=x",
        hostKey: "x",
      },
    ),
  ).toBeNull();
});

test("only a loopback page counts as World's computer", () => {
  for (const host of ["localhost", "app.localhost", "127.0.0.1", "[::1]"])
    expect(pageOnWorldComputer(host)).toBe(true);
  for (const host of ["192.0.2.10", "world.example", "198.51.100.7"])
    expect(pageOnWorldComputer(host)).toBe(false);
});

test("stored choices keep only valid aliases and default to the browser editor", () => {
  expect(parseDesktopEditorPrefs(null)).toEqual({
    editor: "vscode",
    preferDesktop: false,
    aliases: {},
  });
  expect(parseDesktopEditorPrefs("{oops")).toEqual(
    parseDesktopEditorPrefs(null),
  );
  expect(
    parseDesktopEditorPrefs(
      JSON.stringify({
        editor: "unknown",
        preferDesktop: true,
        aliases: {
          world: { alias: "worldbox", label: "World's computer" },
          bad: { alias: "host -o x", label: "bad" },
          nolabel: { alias: "box" },
        },
      }),
    ),
  ).toEqual({
    editor: "vscode",
    preferDesktop: true,
    aliases: {
      world: { alias: "worldbox", label: "World's computer" },
      nolabel: { alias: "box", label: "nolabel" },
    },
  });
  expect(DESKTOP_ALIAS_LIMIT).toBeGreaterThan(0);
});
