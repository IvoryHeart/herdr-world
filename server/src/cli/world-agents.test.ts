import { expect, test } from "bun:test";
import { httpTransport, parseWorldArgs, runWorldCommand } from "./world";
import { createTestCli } from "./test-context";

test("lost HTTP write confirmations are uncertain and the transport sends only once", async () => {
  const cli = createTestCli();
  let requests = 0;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: () => {
      requests++;
      return new Response("interrupted confirmation", { status: 502 });
    },
  });
  cli.context.runtime.env.HERDR_WORLD_URL = `http://127.0.0.1:${server.port}`;
  cli.context.runtime.env.HERDR_WORLD_TOKEN = "synthetic-cli-token";
  try {
    const transport = httpTransport(cli.context);
    for (const command of ["agent send", "agent start"]) {
      expect(await transport(command, {})).toMatchObject({
        ok: false,
        code: "uncertain",
        error: expect.stringContaining("read before repeating"),
      });
    }
    expect(requests).toBe(2);
  } finally {
    server.stop(true);
    cli.cleanup();
  }
});

test("agent writes and waits parse only their typed arguments", () => {
  expect(parseWorldArgs("agent", ["send", "core-a/t2", "hello"])).toMatchObject(
    {
      command: "agent send",
      params: { target: "core-a/t2", text: "hello" },
    },
  );
  expect(
    parseWorldArgs("agent", [
      "wait",
      "core-a/t2",
      "--until",
      "output",
      "ready",
      "--timeout",
      "0.1",
    ]),
  ).toMatchObject({
    command: "agent wait",
    params: {
      target: "core-a/t2",
      until: "output",
      output: "ready",
      timeout_ms: 100,
    },
  });
  expect(
    parseWorldArgs("agent", [
      "start",
      "--room",
      "core-a/main",
      "--name",
      "helper",
      "--cwd",
      "/tmp/example",
      "codex",
      "do this",
    ]),
  ).toMatchObject({
    command: "agent start",
    params: {
      room: "core-a/main",
      name: "helper",
      cwd: "/tmp/example",
      harness: "codex",
      task: "do this",
    },
  });
  for (const args of [
    ["send", "t2"],
    ["send", "t2", "text", "--force"],
    ["wait", "t2", "--until", "working"],
    ["wait", "t2", "--until", "output"],
    ["wait", "t2", "--timeout", "-1"],
    ["start", "codex", "task"],
    ["start", "--room", "x", "codex", "task", "--on", "other"],
  ])
    expect(() => parseWorldArgs("agent", args)).toThrow();
});

test("agent wait timeout uses ask's exit 5, and start prints the target", async () => {
  const cli = createTestCli();
  try {
    expect(
      await runWorldCommand(
        "agent",
        ["wait", "core-a/t2", "--timeout", "0.1"],
        cli.context,
        async (_command, params) => {
          expect(params.timeout_ms).toBe(100);
          return {
            ok: false,
            code: "timeout",
            error: "wait timed out",
            result: { timed_out: true },
          };
        },
        true,
      ),
    ).toBe(5);
    expect(
      await runWorldCommand(
        "agent",
        ["start", "--room", "core-a/main", "codex", "task"],
        cli.context,
        async () => ({ ok: true, result: { target: "core-a/t3" } }),
        false,
      ),
    ).toBe(0);
    expect(cli.output).toEqual(["core-a/t3"]);
  } finally {
    cli.cleanup();
  }
});

test("runtime and agent reads parse into typed World commands", () => {
  expect(parseWorldArgs("runtime", ["ls", "--json"])).toEqual({
    command: "runtime ls",
    params: {},
    json: true,
  });
  expect(
    parseWorldArgs("agent", ["ls", "--connection", "core-a"]),
  ).toMatchObject({ command: "agent ls", params: { connection: "core-a" } });
  expect(
    parseWorldArgs("agent", ["read", "core-a/t2", "--lines", "20"]),
  ).toMatchObject({
    command: "agent read",
    params: { target: "core-a/t2", lines: 20 },
  });
  for (const args of [
    ["read"],
    ["read", "t2", "--lines", "0"],
    ["read", "t2", "--lines", "1.5"],
    ["send", "t2"],
    ["ls", "extra"],
  ])
    expect(() => parseWorldArgs("agent", args)).toThrow();
});

test("agent read prints screen text even when piped, with explicit JSON available", async () => {
  const cli = createTestCli();
  try {
    const transport = async () => ({
      ok: true,
      result: { target: "core-a/t2", text: "first\nlast" },
    });
    expect(
      await runWorldCommand(
        "agent",
        ["read", "core-a/t2"],
        cli.context,
        transport,
        false,
      ),
    ).toBe(0);
    expect(cli.output).toEqual(["first\nlast"]);
    await runWorldCommand(
      "agent",
      ["read", "core-a/t2", "--json"],
      cli.context,
      transport,
      false,
    );
    expect(JSON.parse(cli.output[1]!).result.target).toBe("core-a/t2");
  } finally {
    cli.cleanup();
  }
});

test("human runtime and agent lists include capability, actionability and status", async () => {
  const cli = createTestCli();
  try {
    await runWorldCommand(
      "runtime",
      ["ls"],
      cli.context,
      async () => ({
        ok: true,
        result: {
          connections: [
            {
              host_id: "local",
              host_label: "This computer",
              connection_id: "core-a",
              kind: "herdr-core",
              version: "0.1.21",
              state: "ready",
              actionable: true,
              agent_verbs: ["ls", "read"],
              manual: "hc --skill",
            },
          ],
        },
      }),
      true,
    );
    expect(cli.output[0]).toContain("This computer");
    expect(cli.output[0]).toContain("core-a: herdr-core 0.1.21");
    expect(cli.output[0]).toContain(
      "actionable; agent verbs: ls, read; manual: hc --skill",
    );
    await runWorldCommand(
      "agent",
      ["ls"],
      cli.context,
      async () => ({
        ok: true,
        result: {
          agents: [
            {
              target: "core-a/t2",
              status: "idle",
              name: "Builder",
              agent: "codex",
            },
          ],
        },
      }),
      true,
    );
    expect(cli.output[1]).toBe("core-a/t2\tidle\tBuilder");
  } finally {
    cli.cleanup();
  }
});
