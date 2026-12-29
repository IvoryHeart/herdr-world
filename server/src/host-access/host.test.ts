import { expect, test } from "bun:test";
import { coreHostShell, hostReach, HostUnavailableError } from "./host";
import { HostReachPublication } from "./reach";
import {
  CoreRpcError,
  CoreUnavailableError,
  CoreUnsupportedError,
} from "../herdr-core/errors";
import { createMemoryHost } from "../memory/host";
import { remoteMemoryFiles } from "../memory/files";
import { parseStatLines } from "./stat";

const full = () =>
  new CoreRpcError("16 execs are running already", -32000, "unavailable");
const scheduler = {
  schedule(run: () => void) {
    run();
    return { cancel() {} };
  },
};

test("Library discovery on a busy BSD host bounds printenv and recovers a refused read", async () => {
  let active = 0;
  let peak = 0;
  let homeCalls = 0;
  const output = (text: string) => ({
    code: 0,
    stdout: Buffer.from(text).toString("base64"),
  });
  const shell = coreHostShell({
    scheduler,
    async hostFiles(method, params) {
      if (method === "file.read") {
        expect(params.path).toBe("/example/AGENTS.md");
        return { text: "hello" };
      }
      expect(method).toBe("machine.exec");
      const argv = params.argv as string[];
      if (argv[0] === "printenv") {
        if (argv[1] === "HOME" && ++homeCalls === 1) throw full();
        peak = Math.max(peak, ++active);
        await Promise.resolve();
        active--;
        return argv[1] === "HOME" ? output("/example\n") : { code: 1 };
      }
      if (argv[0] === "stat" && argv[1] === "-f")
        return output(
          argv.at(-1) === "/"
            ? "41ed 2 704 1 1 16777231 2 /\n"
            : "81a4 1 5 1 1 16777231 3 /example/AGENTS.md\n",
        );
      if (argv[0] === "realpath" && ["/", "/example"].includes(argv.at(-1)!))
        return output(argv.at(-1)! + "\n");
      return { code: 1 };
    },
  });
  const files = remoteMemoryFiles(shell);
  const host = createMemoryHost({ files: () => files });
  expect(
    await host.execute({ action: "environment", paths: [] }),
  ).toMatchObject({ home: "/example" });
  expect(homeCalls).toBe(2);
  expect(peak).toBeLessThanOrEqual(4);
  expect((await hostReach(shell)).stat).toBe("bsd");
  const source = {
    id: "s",
    shape: "file",
    path: "/example/AGENTS.md",
    kind: "instructions",
    harnesses: ["pi"],
    load: "startup-candidate",
  };
  expect(
    await host.execute({ action: "list", sources: [source] }),
  ).toMatchObject({
    entries: [{ path: "AGENTS.md", state: "available" }],
  });
  expect(
    await host.execute({ action: "read", source, path: "AGENTS.md" }),
  ).toMatchObject({ content: "hello" });
});

test("a full core reports its reply, leaves reach recoverable and never retries writes", async () => {
  const logs: string[] = [];
  let calls = 0;
  const shell = coreHostShell({
    scheduler,
    onFailure: (message) => logs.push(message),
    async hostFiles() {
      calls++;
      throw full();
    },
  });
  const reason = "machine.exec (unavailable): 16 execs are running already";
  await expect(hostReach(shell)).rejects.toThrow(reason);
  expect(logs).toHaveLength(1);
  expect(logs[0]).toContain(reason);
  expect(calls).toBe(3);
  await expect(hostReach(shell)).rejects.toThrow(reason);
  expect(calls).toBe(6);
  await expect(shell.exec(["mkdir", "/example"], 1000)).rejects.toThrow(reason);
  expect(calls).toBe(7);
});

test("a busy read does not dispatch again after its deadline", async () => {
  let now = 0;
  let calls = 0;
  const shell = coreHostShell({
    clock: { now: () => now, monotonic: () => now },
    scheduler: {
      schedule(run) {
        now = 1000;
        run();
        return { cancel() {} };
      },
    },
    async hostFiles() {
      calls++;
      throw full();
    },
  });
  await expect(shell.exec(["stat", "/"], 1000)).rejects.toThrow("16 execs");
  expect(now).toBe(1000);
  expect(calls).toBe(1);
});

test("core file errors distinguish refusals and timeouts without publishing private text", async () => {
  const logs: string[] = [];
  const errors = [
    new CoreRpcError(
      "cannot read /private/example",
      -32000,
      "permission_denied",
    ),
    new CoreUnavailableError("timeout: file.read"),
  ];
  const shell = coreHostShell({
    onFailure: (message) => logs.push(message),
    async hostFiles() {
      throw errors.shift();
    },
  });
  await expect(shell.readText!("/example", 1000)).rejects.toThrow(
    "permission_denied",
  );
  await expect(shell.readText!("/example", 1000)).rejects.toThrow("timed out");
  expect(logs[0]).toContain("permission_denied");
  expect(logs[1]).toContain("timed out");
  expect(logs.join(" ")).not.toContain("/private");
});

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
