import { afterEach, expect, jest, setSystemTime, spyOn, test } from "bun:test";
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import {
  createTerminalUploadHandler,
  remoteTerminalCleanupScript,
  remoteTerminalUploadScript,
  sanitizeTerminalUploadName,
  terminalUploadRequestBodyLimit,
  TERMINAL_UPLOAD_TIMEOUT_MS,
} from "./terminal-upload";

import {
  acquireSshSession,
  registerSshMaster,
  unregisterSshMaster,
  SSH_SESSION_LIMIT,
} from "../terminal/ssh-sessions";

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
  );
});

async function root() {
  const path = await mkdtemp(join(tmpdir(), "terminal-upload-test-"));
  roots.push(path);
  return path;
}

function request(body: string | ReadableStream<Uint8Array>) {
  return new Request("http://localhost/api/terminal-upload", {
    method: "POST",
    body,
  });
}

test.each([
  ["../../secret.txt", "secret.txt"],
  ["C:\\dir\\some file.txt", "some_file.txt"],
  ["'$(touch x)'.sh", "___touch_x__.sh"],
  ["line\nname ü.txt", "line_name__.txt"],
  ["a".repeat(150) + ".md", "a".repeat(117) + ".md"],
])("sanitizes terminal filename %s", (input, expected) => {
  expect(sanitizeTerminalUploadName(input)).toBe(expected);
});

test.each([
  ["CON.txt", "_CON.txt"],
  ["nul.tar.gz", "_nul.tar.gz"],
  ["COM1.log", "_COM1.log"],
  ["LPT9", "_LPT9"],
  ["report.", "report"],
  ["normal.txt", "normal.txt"],
])("keeps Windows upload name %s usable", (input, expected) => {
  expect(sanitizeTerminalUploadName(input, "win32")).toBe(expected);
});

test("streams a file to a private directory and retains an empty file", async () => {
  const temp = await root();
  const handle = createTerminalUploadHandler({
    sshHost: () => undefined,
    tempRoot: () => temp,
  });
  const response = await handle(
    request(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("hel"));
          controller.enqueue(new TextEncoder().encode("lo"));
          controller.close();
        },
      }),
    ),
    "a file.txt",
  );
  expect(response.status).toBe(200);
  const body = (await response.json()) as { path: string; text: string };
  expect(basename(body.path)).toBe("a_file.txt");
  expect(await readFile(body.path, "utf8")).toBe("hello");
  if (process.platform !== "win32") {
    expect(
      (
        await stat(
          join(temp, `herdr-world-uploads-${process.getuid?.() ?? "user"}`),
        )
      ).mode & 0o777,
    ).toBe(0o700);
    expect((await stat(body.path)).mode & 0o777).toBe(0o600);
  }
  const empty = await handle(request(""), "empty.txt");
  expect(empty.status).toBe(200);
  expect(basename(((await empty.json()) as { path: string }).path)).toBe(
    "empty.txt",
  );
});

test("size cap removes the partial file", async () => {
  const temp = await root();
  const handle = createTerminalUploadHandler({
    sshHost: () => undefined,
    tempRoot: () => temp,
    maxBytes: 3,
  });
  const response = await handle(
    request(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("123"));
          controller.enqueue(new TextEncoder().encode("4"));
          controller.close();
        },
      }),
    ),
    "too-big.txt",
  );
  expect(response.status).toBe(413);
  const uploadRoot = join(
    temp,
    `herdr-world-uploads-${process.getuid?.() ?? "user"}`,
  );
  expect(await readdir(uploadRoot)).toEqual([]);
});

test("refuses a symlinked root and sweeps expired uploads", async () => {
  const temp = await root();
  const uploadRoot = join(
    temp,
    `herdr-world-uploads-${process.getuid?.() ?? "user"}`,
  );
  const handle = createTerminalUploadHandler({
    sshHost: () => undefined,
    tempRoot: () => temp,
    retentionHours: 1,
  });
  const first = (await (await handle(request("old"), "old.txt")).json()) as {
    path: string;
  };
  const directory = join(uploadRoot, (await readdir(uploadRoot))[0]);
  const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
  await utimes(directory, old, old);
  await handle(request("new"), "new.txt");
  expect(await Bun.file(first.path).exists()).toBe(false);

  await rm(uploadRoot, { recursive: true });
  await symlink(temp, uploadRoot, "junction");
  expect((await handle(request("blocked"), "blocked.txt")).status).toBe(500);
  expect(await readdir(temp)).toEqual([
    `herdr-world-uploads-${process.getuid?.() ?? "user"}`,
  ]);
});

test("sweeps expired uploads at startup and without a later upload", async () => {
  jest.useFakeTimers();
  let handle: ReturnType<typeof createTerminalUploadHandler> | undefined;
  try {
    const temp = await root();
    handle = createTerminalUploadHandler({
      sshHost: () => undefined,
      tempRoot: () => temp,
      retentionHours: 1,
    });
    const first = (await (
      await handle(request("first"), "first.txt")
    ).json()) as {
      path: string;
    };
    const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await utimes(dirname(first.path), old, old);
    await handle.startCleanup();
    expect(await Bun.file(first.path).exists()).toBe(false);

    const second = (await (
      await handle(request("second"), "second.txt")
    ).json()) as {
      path: string;
    };
    await utimes(dirname(second.path), old, old);
    jest.advanceTimersByTime(60 * 60 * 1000);
    await handle.startCleanup();
    expect(await Bun.file(second.path).exists()).toBe(false);
  } finally {
    handle?.stopCleanup();
    jest.useRealTimers();
  }
});

test.skipIf(process.platform === "win32")(
  "remote scripts create a private staged file and sweep it later",
  async () => {
    const temp = await root();
    const source = join(temp, "source");
    await writeFile(source, "remote bytes");
    const proc = Bun.spawn(
      ["sh", "-c", remoteTerminalUploadScript("a_file.txt", 60)],
      {
        env: { ...process.env, TMPDIR: temp + "//" },
        stdin: Bun.file(source),
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const [code, path, stderr] = await Promise.all([
      proc.exited,
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ]);
    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(path).not.toContain("//herdr-world-uploads-");
    expect(await readFile(path, "utf8")).toBe("remote bytes");
    expect((await stat(path)).mode & 0o777).toBe(0o600);

    const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await utimes(dirname(path), old, old);
    const cleanup = Bun.spawn(["sh", "-c", remoteTerminalCleanupScript(60)], {
      env: { ...process.env, TMPDIR: temp },
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(await cleanup.exited).toBe(0);
    expect(await Bun.file(path).exists()).toBe(false);
  },
);

test("a failed request stream removes the partial upload", async () => {
  const temp = await root();
  const handle = createTerminalUploadHandler({
    sshHost: () => undefined,
    tempRoot: () => temp,
  });
  let pulls = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (pulls++ === 0)
        controller.enqueue(new TextEncoder().encode("partial"));
      else controller.error(new Error("client disconnected"));
    },
  });
  const response = await handle(request(stream), "interrupted.txt");
  expect(response.status).toBe(500);
  expect(
    await readdir(
      join(temp, `herdr-world-uploads-${process.getuid?.() ?? "user"}`),
    ),
  ).toEqual([]);
});

test("HTTP uploads honor a configured cap above Bun's default body limit", async () => {
  const previous = process.env.HERDR_WORLD_UPLOAD_MAX_BYTES;
  process.env.HERDR_WORLD_UPLOAD_MAX_BYTES = String(140 * 1024 * 1024);
  const temp = await root();
  const handle = createTerminalUploadHandler({
    sshHost: () => undefined,
    tempRoot: () => temp,
  });
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    maxRequestBodySize: terminalUploadRequestBodyLimit(),
    fetch: (req) => handle(req, "large.bin"),
  });
  try {
    const response = await fetch(server.url, {
      method: "POST",
      body: new Uint8Array(129 * 1024 * 1024),
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { path: string };
    expect((await stat(body.path)).size).toBe(129 * 1024 * 1024);
    process.env.HERDR_WORLD_UPLOAD_MAX_BYTES = "1";
    expect(terminalUploadRequestBodyLimit()).toBe(128 * 1024 * 1024);
  } finally {
    server.stop(true);
    if (previous === undefined) delete process.env.HERDR_WORLD_UPLOAD_MAX_BYTES;
    else process.env.HERDR_WORLD_UPLOAD_MAX_BYTES = previous;
  }
});

test.each(["abort", "timeout", "retirement"] as const)(
  "SSH upload %s terminates the process and removes local staging",
  async (reason) => {
    const temp = await root();
    const originalSpawn = Bun.spawn;
    let processStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      processStarted = resolve;
    });
    let child: Bun.Subprocess | undefined;
    type SpawnOptions = NonNullable<Parameters<typeof Bun.spawn>[1]>;
    const spawn = spyOn(Bun, "spawn").mockImplementation(((
      command: string[] | (SpawnOptions & { cmd: string[] }),
      options?: SpawnOptions,
    ) => {
      const argv = Array.isArray(command) ? command : command.cmd;
      expect(argv[0]).toBe("ssh");
      child = originalSpawn(
        [process.execPath, "-e", "setInterval(() => {}, 1000)"],
        Array.isArray(command) ? options : command,
      );
      processStarted();
      return child;
    }) as typeof Bun.spawn);
    const controller = new AbortController();
    const runtimeAbort = new AbortController();
    const handle = createTerminalUploadHandler({
      sshHost: () => "test-host",
      runtimeSignal: runtimeAbort.signal,
      tempRoot: () => temp,
      uploadTimeoutMs: reason === "timeout" ? 25 : 5_000,
    });
    try {
      const pending = handle(
        new Request("http://localhost/api/terminal-upload", {
          method: "POST",
          body: "partial transfer",
          signal: controller.signal,
        }),
        "file.txt",
      );
      await started;
      if (reason === "abort") controller.abort();
      if (reason === "retirement") runtimeAbort.abort();
      expect((await pending).status).toBe(502);
      expect(child?.signalCode).toBe("SIGKILL");
      expect(
        await readdir(
          join(temp, `herdr-world-uploads-${process.getuid?.() ?? "user"}`),
        ),
      ).toEqual([]);
    } finally {
      child?.kill();
      if (child) await child.exited;
      spawn.mockRestore();
    }
  },
);

test.each([undefined, "upload.example"])(
  "retirement during streaming prevents upload dispatch to %s",
  async (host) => {
    const temp = await root();
    const handle = createTerminalUploadHandler({
      sshHost: () => host,
      tempRoot: () => temp,
    });
    const reading = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    let current = true;
    const spawn = spyOn(Bun, "spawn");
    try {
      const pending = handle(
        request(
          new ReadableStream({
            async start(controller) {
              controller.enqueue(new TextEncoder().encode("payload"));
              reading.resolve();
              await release.promise;
              controller.close();
            },
          }),
        ),
        "sample.txt",
        () => current,
      );
      await reading.promise;
      current = false;
      release.resolve();
      expect((await pending).status).toBe(409);
      expect(spawn).not.toHaveBeenCalled();
    } finally {
      spawn.mockRestore();
    }
  },
);

test.each(["upload", "cleanup"])(
  "retirement cancels a queued remote %s without spawning or retaining staging",
  async (operation) => {
    const temp = await root();
    const destination = "queued-upload.example";
    const held = await Promise.all(
      Array.from({ length: SSH_SESSION_LIMIT }, () =>
        acquireSshSession(destination),
      ),
    );
    const reached = Promise.withResolvers<void>();
    const owner = {};
    const controller = new AbortController();
    const controlPath = "/synthetic/upload/m.ctl";
    registerSshMaster(owner, {
      destination,
      controlPath,
      isListening: () => {
        reached.resolve();
        return true;
      },
      isAlive: async () => true,
    });
    const handle = createTerminalUploadHandler({
      sshHost: () => destination,
      sshControlPath: controlPath,
      runtimeSignal: controller.signal,
      tempRoot: () => temp,
    });
    const spawn = spyOn(Bun, "spawn");
    const pending = (
      operation === "upload"
        ? handle(request("payload"), "sample.txt")
        : handle.startCleanup()
    ).catch((error) => error);
    try {
      await reached.promise;
      controller.abort(new Error("runtime retired"));
      held[0]();
      const result = await pending;
      if (result instanceof Response)
        expect(await result.json()).toEqual({ error: "runtime retired" });
      else expect(result).toBeInstanceOf(Error);
      expect(spawn).not.toHaveBeenCalled();
      expect(
        await readdir(
          join(temp, `herdr-world-uploads-${process.getuid?.() ?? "user"}`),
        ),
      ).toEqual([]);
    } finally {
      for (const release of held) release();
      await pending;
      handle.stopCleanup();
      spawn.mockRestore();
      unregisterSshMaster(owner);
    }
  },
);

test.skipIf(process.platform === "win32")(
  "remote scripts refuse unsafe existing upload roots before sweeping or staging",
  async () => {
    for (const mode of [0o700, 0o770, 0o707]) {
      const temp = await root();
      const uploadRoot = join(temp, `herdr-world-uploads-${process.getuid!()}`);
      const expired = join(uploadRoot, "upload-expired");
      await mkdir(expired, { recursive: true, mode: 0o700 });
      await chmod(uploadRoot, mode);
      const sentinel = join(expired, "keep.txt");
      await writeFile(sentinel, "untouched");
      const old = new Date(0);
      await utimes(expired, old, old);
      // A synthetic stat observation tests a foreign uid without requiring root.
      const foreignOwner =
        mode === 0o700
          ? `stat() { if [ "$1" = -c ] && [ "$2" = %u ]; then echo ${process.getuid!() + 1}; else command stat "$@"; fi; }\n`
          : "";
      for (const script of [
        remoteTerminalCleanupScript(60),
        remoteTerminalUploadScript("blocked.txt", 60),
      ]) {
        const proc = Bun.spawn(["sh", "-c", foreignOwner + script], {
          env: { ...process.env, TMPDIR: temp },
          stdin: "pipe",
          stdout: "pipe",
          stderr: "pipe",
        });
        proc.stdin.write("blocked");
        proc.stdin.end();
        const [code, stdout] = await Promise.all([
          proc.exited,
          new Response(proc.stdout).text(),
        ]);
        expect(code).toBe(1);
        expect(stdout).toBe("");
        expect(await readFile(sentinel, "utf8")).toBe("untouched");
        expect(await readdir(uploadRoot)).toEqual(["upload-expired"]);
      }
    }
  },
);

test("the exact upload size limit is accepted with the five-minute deadline", async () => {
  expect(TERMINAL_UPLOAD_TIMEOUT_MS).toBe(300_000);
  const temp = await root();
  const handle = createTerminalUploadHandler({
    sshHost: () => undefined,
    tempRoot: () => temp,
    maxBytes: 3,
  });
  const response = await handle(request("123"), "exact.txt");
  expect(response.status).toBe(200);
  expect(await readFile((await response.json()).path, "utf8")).toBe("123");
});

test("an SSH upload without an injected timeout gives its process the five-minute deadline", async () => {
  const temp = await root();
  const originalSpawn = Bun.spawn;
  const timeouts: Array<number | undefined> = [];
  type SpawnOptions = NonNullable<Parameters<typeof Bun.spawn>[1]>;
  const spawn = spyOn(Bun, "spawn").mockImplementation(((
    argv: string[],
    options: SpawnOptions,
  ) => {
    expect(argv[0]).toBe("ssh");
    timeouts.push(options.timeout);
    // A local stand-in for the remote script: it prints the staged path.
    return originalSpawn(
      [process.execPath, "-e", "process.stdout.write('/synthetic/up/a.txt')"],
      options,
    );
  }) as unknown as typeof Bun.spawn);
  // Frozen time: the session slot deducts its wait, which must not move the
  // asserted default by a millisecond.
  setSystemTime(new Date("2026-01-01T00:00:00Z"));
  try {
    const handle = createTerminalUploadHandler({
      sshHost: () => "deadline.example",
      tempRoot: () => temp,
    });
    const response = await handle(request("payload"), "a.txt");
    expect(response.status).toBe(200);
    expect((await response.json()).path).toBe("/synthetic/up/a.txt");
    expect(timeouts).toEqual([300_000]);
  } finally {
    setSystemTime();
    spawn.mockRestore();
  }
});

test("an upload whose connection retires while it waits for an SSH session is never sent", async () => {
  const temp = await root();
  const destination = "waiting-upload.example";
  const held = await Promise.all(
    Array.from({ length: SSH_SESSION_LIMIT }, () =>
      acquireSshSession(destination),
    ),
  );
  const reached = Promise.withResolvers<void>();
  const owner = {};
  const controlPath = "/synthetic/upload/w.ctl";
  registerSshMaster(owner, {
    destination,
    controlPath,
    isListening: () => {
      reached.resolve();
      return true;
    },
    isAlive: async () => true,
  });
  const handle = createTerminalUploadHandler({
    sshHost: () => destination,
    sshControlPath: controlPath,
    tempRoot: () => temp,
  });
  const spawned: unknown[] = [];
  const spawn = spyOn(Bun, "spawn").mockImplementation(((argv: unknown) => {
    spawned.push(argv);
    throw new Error("no SSH in this test");
  }) as unknown as typeof Bun.spawn);
  let current = true;
  try {
    const pending = handle(request("payload"), "sample.txt", () => current);
    await reached.promise;
    // The connection stops being current while the upload waits for a slot;
    // its runtime signal never fires.
    current = false;
    held[0]!();
    const response = await pending;
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: "connection runtime retired",
    });
    expect(spawned).toEqual([]);
    expect(
      await readdir(
        join(temp, `herdr-world-uploads-${process.getuid?.() ?? "user"}`),
      ),
    ).toEqual([]);
  } finally {
    for (const release of held.slice(1)) release();
    spawn.mockRestore();
    unregisterSshMaster(owner);
  }
});
