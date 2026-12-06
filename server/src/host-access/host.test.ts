import { expect, test } from "bun:test";
import { coreHostShell, hostReach, HostUnavailableError } from "./host";
import { HostReachPublication } from "./reach";
import { CoreRpcError, CoreUnsupportedError } from "../herdr-core/errors";
import { parseStatLines } from "./stat";

test("GNU/Linux and BSD/macOS listings have one parser, retaining spaces and link counts", () => {
  for (const line of [
    "81a4 1 12 1790000000 1790000001 8 42 /project/notes with spaces.md",
    "81a4 1 12 1790000000 1790000001 16777220 42 /project/notes with spaces.md",
  ]) {
    const result = parseStatLines(line);
    expect(result.malformed).toBe(0);
    expect(result.entries.get("/project/notes with spaces.md")).toMatchObject({
      kind: "file",
      links: 1,
      size: 12,
      mode: 0o644,
    });
  }
  expect(
    parseStatLines("81a4 2 12 1 1 8 42 /project/hard.md").entries.get(
      "/project/hard.md",
    )?.links,
  ).toBe(2);
  expect(parseStatLines("broken\n").malformed).toBe(1);
});

test("missing core methods and needs_update say update hc, with no command fallback", async () => {
  for (const error of [
    new CoreUnsupportedError("0.1.0", "file.read"),
    new CoreRpcError("old", -32000, "needs_update"),
  ]) {
    const calls: string[] = [];
    const shell = coreHostShell({
      hostFiles: async (method) => {
        calls.push(method);
        throw error;
      },
    });
    await expect(
      shell.readText!("/project/AGENTS.md", 1000),
    ).rejects.toMatchObject({ fix: "update hc" });
    expect(calls).toEqual(["file.read"]);
  }
});

test("stat records retain known newline paths and reject substituted metadata paths", () => {
  const paths = ["/project/line\nbreak.md", "/project/trailing\n"];
  for (const device of [8, 16777220]) {
    const result = parseStatLines(
      paths
        .map(
          (path, index) =>
            `81a4 1 12 1790000000 1790000001 ${device} ${index} ${path}\n`,
        )
        .join(""),
      paths,
    );
    expect(result.malformed).toBe(0);
    expect([...result.entries.keys()]).toEqual(paths);
    const substituted = parseStatLines(
      `81a4 1 12 1790000000 1790000001 ${device} 1 /project/another.md\n`,
      paths,
    );
    expect(substituted.malformed).toBe(1);
    expect(substituted.entries.size).toBe(0);
  }
});

test("core text pages preserve exact contents and a refusal marker is not file text", async () => {
  const offsets: unknown[] = [];
  const shell = coreHostShell({
    hostFiles: async (_method, params) => {
      offsets.push(params.offset);
      return params.offset
        ? { text: "not_text", first: 2, last: 2, lines: 2 }
        : { text: "first\n", first: 1, last: 1, lines: 2 };
    },
  });
  expect(await shell.readText!("/project/readme.md", 1000)).toBe(
    "first\nnot_text",
  );
  expect(offsets).toEqual([undefined, 2]);
});

test("failed reach is probed once, a new generation probes again, Windows runs no program", async () => {
  let probes = 0;
  const core = {
    hostFiles: async () => {
      probes++;
      throw new CoreRpcError("old", -32000, "needs_update");
    },
  };
  const shell = coreHostShell(core);
  await expect(hostReach(shell)).rejects.toBeInstanceOf(HostUnavailableError);
  await expect(hostReach(shell)).rejects.toBeInstanceOf(HostUnavailableError);
  expect(probes).toBe(1);
  await expect(hostReach(coreHostShell(core))).rejects.toBeInstanceOf(
    HostUnavailableError,
  );
  expect(probes).toBe(2);
  expect(await hostReach(coreHostShell(core, true))).toMatchObject({
    route: "core",
    windows: true,
    stat: null,
  });
  expect(probes).toBe(2);
});

test("reach publication waits for the observation event and discards a retired reply", async () => {
  const done = Promise.withResolvers<void>();
  const observed = Promise.withResolvers<{
    route: "local";
    windows: boolean;
  }>();
  let current = true;
  const publication = new HostReachPublication(done.resolve);
  const runtime = {};
  let probes = 0;
  const request = {
    runtime,
    id: "example",
    generation: 3,
    route: "local" as const,
    isCurrent: () => current,
    probe: () => {
      probes++;
      return observed.promise;
    },
  };
  expect(publication.read(request).state).toBe("reading");
  publication.read(request);
  observed.resolve({ route: "local", windows: false });
  await done.promise;
  expect(probes).toBe(1);
  expect(publication.read(request).state).toBe("live");
  current = false;
  expect(
    publication.read({ ...request, runtime: {}, generation: 4 }).state,
  ).toBe("reading");
  await observed.promise;
});
