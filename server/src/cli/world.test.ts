import { describe, expect, test } from "bun:test";
import type { CliContext } from "./command";
import { runCli } from "./index";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { join } from "node:path";
import {
  folderSnapshot,
  writeLegacyVaultFixture,
} from "../../../scripts/vault-legacy.fixture";
import {
  loadOrCreateSessionSecret,
  readWorldCliToken,
  worldCliToken,
} from "../config/session-secret";
import {
  httpTransport,
  parseWorldArgs,
  runWorldCommand,
  WORLD_EXIT,
  type WorldCliTransport,
} from "./world";
import { WORLD_SKILL } from "./world-skill";

function context() {
  const out: string[] = [];
  const err: string[] = [];
  const value = {
    version: "0.0.0-test",
    runtime: {
      platform: "linux",
      arch: "x64",
      homeDir: "/home/example",
      execPath: "/usr/bin/bun",
      argv: [],
      env: { HERDR_PANE_ID: "w1:p1" },
    },
    runCommand: () => 0,
    captureCommand: () => "",
    log: (line: string) => out.push(line),
    error: (line: string) => err.push(line),
  } as unknown as CliContext;
  return { context: value, out, err };
}

describe("parsing", () => {
  test("ask ls uses result ls's common flags without a state filter", () => {
    expect(parseWorldArgs("ask", ["ls", "--json"])).toEqual({
      command: "ask ls",
      params: {},
      json: true,
    });
    expect(() => parseWorldArgs("ask", ["ls", "--all"])).toThrow();
    expect(() => parseWorldArgs("ask", ["ls", "extra"])).toThrow();
  });

  test("command words cannot become questions, including after flags", () => {
    for (const word of [
      "ls",
      "list",
      "get",
      "answer",
      "withdraw",
      "help",
      "acknowledge",
    ]) {
      for (const question of [word, ` ${word.toUpperCase()} `]) {
        expect(() => parseWorldArgs("ask", ["--json", question])).toThrow(
          "herdr-world ask",
        );
      }
      if (word !== "ls")
        expect(() => parseWorldArgs("ask", [word])).toThrow("herdr-world ask");
    }
    expect(parseWorldArgs("ask", ["list the options?"]).params.question).toBe(
      "list the options?",
    );
    expect(parseWorldArgs("ask", ["Proceed?"]).params.question).toBe(
      "Proceed?",
    );
  });

  test("ask cause keys and withdrawal use the existing ask command", () => {
    expect(
      parseWorldArgs("ask", ["READY?", "--key", "crew:7", "--owner-only"]),
    ).toMatchObject({ command: "ask", params: { key: "crew:7" } });
    expect(
      parseWorldArgs("ask", ["withdraw", "q-example", "--json"]),
    ).toMatchObject({
      command: "ask withdraw",
      params: { id: "q-example" },
      json: true,
    });
  });

  test("each verb becomes one service command", () => {
    expect(
      parseWorldArgs("board", ["card", "pin", "me", "10,20"]),
    ).toMatchObject({
      command: "board card pin",
      params: { target: "me", x: 10, y: 20 },
    });
    expect(
      parseWorldArgs("board", ["card", "move", "tab:w1:t2", "--by=-5,3"]),
    ).toMatchObject({ params: { target: "tab:w1:t2", x: -5, y: 3 } });
    expect(
      parseWorldArgs("board", ["card", "group", "me", "--with", "pane:w1:p3"]),
    ).toMatchObject({
      command: "board card group",
      params: { with: "pane:w1:p3" },
    });
    expect(
      parseWorldArgs("board", ["card", "colour", "me", "default"]).command,
    ).toBe("colour reset");
    expect(
      parseWorldArgs("colour", ["set", "me", "teal", "--json"]),
    ).toMatchObject({
      command: "colour set",
      params: { target: "me", colour: "teal" },
      json: true,
    });
    expect(
      parseWorldArgs("town", ["desk", "move", "me", "--last", "--herdr"]),
    ).toMatchObject({ params: { onto: null, herdr: true } });
    expect(
      parseWorldArgs("ask", ["Ship?", "--options", "yes, no", "--owner-only"]),
    ).toMatchObject({
      command: "ask",
      params: { question: "Ship?", options: ["yes", "no"], owner_only: true },
    });
    expect(
      parseWorldArgs("result", ["--task", "FM-1", "Done", "--pr", "7"]),
    ).toMatchObject({ params: { task: "FM-1", summary: "Done", pr: 7 } });
    expect(parseWorldArgs("spawned-by", ["w1:p3"]).params).toEqual({
      parent: "w1:p3",
    });
  });

  test("withdrawal can recover a cause key without an ask ID", () => {
    expect(
      parseWorldArgs("ask", ["withdraw", "--key", "crew:7", "--json"]),
    ).toMatchObject({
      command: "ask withdraw",
      params: { key: "crew:7" },
      json: true,
    });
    expect(() =>
      parseWorldArgs("ask", ["withdraw", "q-example", "--key", "crew:7"]),
    ).toThrow("either");
  });

  test("bad input is a usage error", () => {
    expect(() => parseWorldArgs("board", ["card", "pin", "me"])).toThrow("X,Y");
    expect(() => parseWorldArgs("town", ["desk", "move", "me"])).toThrow(
      "--onto",
    );
    expect(() =>
      parseWorldArgs("colour", ["set", "host:studio", "red"]),
    ).toThrow("no colour");
    expect(() => parseWorldArgs("result", ["Done"])).toThrow("--task");
  });
});

describe("running", () => {
  test("ask list and help fail before transport or fallback alerts", async () => {
    for (const word of [
      "list",
      "help",
      "get",
      "answer",
      "withdraw",
      "acknowledge",
    ]) {
      const { context: ctx } = context();
      let effects = 0;
      await expect(
        runWorldCommand(
          "ask",
          [word],
          ctx,
          async () => {
            effects++;
            return { ok: false, code: "unavailable" };
          },
          true,
          () => {
            effects++;
            return { shown: true, reason: "unexpected" };
          },
        ),
      ).rejects.toThrow("herdr-world ask");
      expect(effects).toBe(0);
    }
  });

  test("ask ls has result ls's line output, empty output and JSON envelope", async () => {
    const entries = [
      { id: "q-example", state: "open", age_ms: 1000, question: "Proceed?" },
    ];
    for (const command of ["ask", "result"]) {
      for (const json of [false, true]) {
        const { context: ctx, out } = context();
        expect(
          await runWorldCommand(
            command,
            ["ls", ...(json ? ["--json"] : [])],
            ctx,
            async (verb) => {
              expect(verb).toBe(`${command} ls`);
              return { ok: true, result: entries };
            },
            true,
          ),
        ).toBe(0);
        expect(out).toEqual([
          json
            ? JSON.stringify({ ok: true, result: entries })
            : JSON.stringify(entries[0]),
        ]);
      }
      const { context: ctx, out } = context();
      await runWorldCommand(
        command,
        ["ls"],
        ctx,
        async () => ({ ok: true, result: [] }),
        true,
      );
      expect(out).toEqual(["(none)"]);
    }
  });

  test("a retained answered cause prints its answer in human output", async () => {
    const { context: ctx, out } = context();
    const transport: WorldCliTransport = async () => ({
      ok: true,
      result: { id: "q-example", answer: { text: "Wait" } },
    });
    expect(
      await runWorldCommand(
        "ask",
        ["Ship?", "--key", "crew:7"],
        ctx,
        transport,
        true,
      ),
    ).toBe(0);
    expect(out).toEqual(["Wait"]);
  });

  test("an answered withdrawal is explicit in human output", async () => {
    const { context: ctx, out } = context();
    const transport: WorldCliTransport = async () => ({
      ok: true,
      result: {
        id: "q-example",
        withdrawn: { at: 1 },
        answer: { text: "Wait" },
      },
    });
    expect(
      await runWorldCommand(
        "ask",
        ["withdraw", "q-example"],
        ctx,
        transport,
        true,
      ),
    ).toBe(0);
    expect(out).toEqual(["q-example withdrawn (answered: Wait)"]);
  });

  test("a withdrawn ask releases --wait without handing an invented answer to the agent", async () => {
    const { context: ctx, out } = context();
    let calls = 0;
    const transport: WorldCliTransport = async () => ({
      ok: true,
      actor: { label: "Example", verified: true },
      result:
        ++calls === 1
          ? { id: "q-example" }
          : { id: "q-example", withdrawn: { at: 1 } },
    });
    expect(
      await runWorldCommand(
        "ask",
        ["Ship?", "--wait", "--json"],
        ctx,
        transport,
      ),
    ).toBe(0);
    expect(calls).toBe(2);
    expect(JSON.parse(out[0]!).result).toEqual({
      id: "q-example",
      withdrawn: { at: 1 },
    });
  });

  test("a dismissed ask releases --wait and says so, without an answer", async () => {
    const { context: ctx, out } = context();
    let calls = 0;
    const transport: WorldCliTransport = async () => ({
      ok: true,
      actor: { label: "Example", verified: true },
      result:
        ++calls === 1
          ? { id: "q-example" }
          : { id: "q-example", dismissed: { at: 1, by: "owner" } },
    });
    expect(
      await runWorldCommand("ask", ["Ship?", "--wait"], ctx, transport, true),
    ).toBe(0);
    expect(calls).toBe(2);
    expect(out).toEqual([
      "q-example dismissed by the owner, without an answer",
    ]);
  });

  test("JSON out when piped, and exit codes from the service's answer", async () => {
    const { context: ctx, out } = context();
    const sent: unknown[] = [];
    const transport: WorldCliTransport = async (command, params) => {
      sent.push({ command, params });
      return command === "whoami"
        ? {
            ok: true,
            actor: { label: "claude in w1:p1", verified: true },
            result: {},
          }
        : { ok: false, code: "refused", error: "add --herdr" };
    };
    expect(await runWorldCommand("whoami", [], ctx, transport, false)).toBe(0);
    expect(JSON.parse(out[0]!)).toMatchObject({ ok: true });
    expect(
      await runWorldCommand(
        "town",
        ["desk", "move", "me", "--last"],
        ctx,
        transport,
        false,
      ),
    ).toBe(WORLD_EXIT.refused);
    expect(sent[1]).toEqual({
      command: "town desk move",
      params: { target: "me", onto: null, herdr: false },
    });
  });

  test("--wait asks again until the question is answered, or times out", async () => {
    const { context: ctx, out } = context();
    let polls = 0;
    const transport: WorldCliTransport = async (command) => {
      if (command === "ask") return { ok: true, result: { id: "q-1" } };
      polls += 1;
      return {
        ok: true,
        result: { id: "q-1", answer: polls >= 2 ? { text: "yes" } : undefined },
      };
    };
    expect(
      await runWorldCommand("ask", ["Ship?", "--wait"], ctx, transport, true),
    ).toBe(0);
    expect(out.at(-1)).toBe("yes");
    const never: WorldCliTransport = async (command) =>
      command === "ask"
        ? { ok: true, result: { id: "q-2" } }
        : { ok: true, result: { id: "q-2" } };
    expect(
      await runWorldCommand(
        "ask",
        ["Ship?", "--wait", "--timeout", "0.001"],
        ctx,
        never,
        false,
      ),
    ).toBe(WORLD_EXIT.timeout);
  });
});

describe("--wait across a World restart (#1919)", () => {
  /** Fake --wait time: a pause advances it at once. */
  function fakeTime() {
    let now = 0;
    const pauses: number[] = [];
    return {
      pauses,
      time: {
        monotonic: () => now,
        pause: async (ms: number) => {
          pauses.push(ms);
          now += ms;
        },
      },
    };
  }

  test("the wait resumes once World answers again, and names the question", async () => {
    const { context: ctx, out, err } = context();
    const { time, pauses } = fakeTime();
    const replies = [
      {
        ok: false,
        code: "unavailable",
        error: "World service at http://127.0.0.1:1 answered 503 without JSON",
      },
      {
        ok: false,
        code: "unavailable",
        error: "World service not reachable at http://127.0.0.1:1: ECONNRESET",
      },
      { ok: true, result: { id: "q-7", answer: { text: "yes" } } },
    ];
    const transport: WorldCliTransport = async (command) =>
      command === "ask"
        ? { ok: true, result: { id: "q-7" } }
        : replies.shift()!;
    expect(
      await runWorldCommand(
        "ask",
        ["Ship?", "--wait"],
        ctx,
        transport,
        true,
        undefined,
        time,
      ),
    ).toBe(0);
    expect(out.at(-1)).toBe("yes");
    expect(pauses).toEqual([2_000, 2_000]);
    expect(err).toEqual([
      "q-7: World is not answering (World service at http://127.0.0.1:1 answered 503 without JSON); still waiting for the answer",
    ]);
  });

  test("a World that stays away ends the wait at its timeout, with the question", async () => {
    const { context: ctx, out, err } = context();
    const { time } = fakeTime();
    const transport: WorldCliTransport = async (command) =>
      command === "ask"
        ? { ok: true, result: { id: "q-8" } }
        : { ok: false, code: "unavailable", error: "ECONNREFUSED" };
    expect(
      await runWorldCommand(
        "ask",
        ["Ship?", "--wait", "--timeout", "5"],
        ctx,
        transport,
        true,
        undefined,
        time,
      ),
    ).toBe(WORLD_EXIT.timeout);
    expect(out).toEqual([]);
    expect(err).toEqual([
      "q-8: World is not answering (ECONNREFUSED); still waiting for the answer",
      "q-8: no answer yet",
    ]);
  });

  test("a refusal still ends the wait, naming the question", async () => {
    const { context: ctx, err } = context();
    const transport: WorldCliTransport = async (command) =>
      command === "ask"
        ? { ok: true, result: { id: "q-9" } }
        : { ok: false, code: "not_found", error: "no such ask" };
    expect(
      await runWorldCommand(
        "ask",
        ["Ship?", "--wait"],
        ctx,
        transport,
        true,
        undefined,
        fakeTime().time,
      ),
    ).not.toBe(0);
    expect(err.at(-1)).toBe("herdr-world ask: no such ask (question q-9)");
  });
});

test("--skill prints the agent guide", async () => {
  const { context: ctx, out } = context();
  expect(await runCli(["--skill"], ctx)).toBe(0);
  expect(out[0]).toBe(WORLD_SKILL);
  expect(WORLD_SKILL).toMatchSnapshot();
});

describe("service owner alert", () => {
  test("all refusal and recording outcomes retain their evidence", async () => {
    for (const code of ["refused", "usage", "question_cap", "unavailable"])
      for (const recorded of [undefined, null, false, true]) {
        const { context: ctx, out } = context();
        let alerts = 0;
        const quiet = code !== "unavailable" || recorded === true;
        const exit = await runWorldCommand(
          "ask",
          ["Continue?", "--json"],
          ctx,
          async () => ({
            ok: false,
            code,
            recorded,
            error: "synthetic failure",
          }),
          false,
          () => {
            alerts++;
            return { shown: true, reason: "shown" };
          },
        );
        expect(alerts).toBe(quiet ? 0 : 1);
        expect(exit).toBe(
          code === "usage"
            ? WORLD_EXIT.usage
            : code === "unavailable"
              ? WORLD_EXIT.failure
              : WORLD_EXIT.refused,
        );
        expect(JSON.parse(out[0]!)).toMatchObject({
          code,
          recorded:
            recorded === true
              ? true
              : code !== "unavailable" || recorded === false
                ? false
                : null,
        });
      }
  });

  test("a caller-verification refusal keeps its reason and never alerts", async () => {
    const { context: ctx, out, err } = context();
    const error = "caller verification is unavailable on this platform";
    let alerts = 0;
    for (const json of [true, false]) {
      expect(
        await runWorldCommand(
          "ask",
          ["Continue?", "--key", "example", ...(json ? ["--json"] : [])],
          ctx,
          async () => ({ ok: false, code: "refused", error }),
          !json,
          () => {
            alerts++;
            return { shown: true, reason: "shown" };
          },
        ),
      ).toBe(WORLD_EXIT.refused);
    }
    expect(alerts).toBe(0);
    expect(JSON.parse(out[0]!)).toMatchObject({
      code: "refused",
      error,
      recorded: false,
      notified: null,
    });
    expect(err).toEqual([`herdr-world ask: ${error}`]);
  });

  test("repeated question-cap refusals stay quiet and preserve the wait error", async () => {
    const { context: ctx, out } = context();
    let alerts = 0;
    const transport: WorldCliTransport = async () => ({
      ok: false,
      code: "question_cap",
      recorded: false,
      error:
        "you have 20 open questions; wait until a question closes before asking again",
    });
    for (let attempt = 0; attempt < 21; attempt++) {
      expect(
        await runWorldCommand(
          "ask",
          ["Continue?", "--json"],
          ctx,
          transport,
          false,
          () => {
            alerts++;
            return { shown: true, reason: "shown" };
          },
        ),
      ).toBe(WORLD_EXIT.refused);
    }
    expect(alerts).toBe(0);
    expect(JSON.parse(out[0]!)).toMatchObject({
      code: "question_cap",
      notified: null,
      error: expect.stringContaining("wait"),
    });
  });

  test("uses the service outcome without starting a CLI-side Herdr send", async () => {
    const { context: ctx, out } = context();
    ctx.captureCommand = () => {
      throw new Error("CLI must not send notifications");
    };
    const transport: WorldCliTransport = async () => ({
      ok: true,
      recorded: true,
      notified: { shown: true, reason: "shown" },
      result: { id: "q-1", created: true },
    });
    expect(
      await runWorldCommand("ask", ["Ship?", "--json"], ctx, transport, false),
    ).toBe(0);
    expect(JSON.parse(out[0]!)).toMatchObject({
      recorded: true,
      notified: { shown: true },
    });
  });
  test("a stored question with no confirmed alert exits not_delivered without waiting", async () => {
    const { context: ctx, err } = context();
    let calls = 0;
    const transport: WorldCliTransport = async () => {
      calls++;
      return {
        ok: true,
        recorded: true,
        notified: { shown: false, reason: "pending" },
        result: { id: "q-1", created: true },
      };
    };
    expect(
      await runWorldCommand("ask", ["Ship?", "--wait"], ctx, transport, true),
    ).toBe(WORLD_EXIT.not_delivered);
    expect(calls).toBe(1);
    expect(err).toEqual([
      "herdr-world ask: recorded q-1, but Herdr showed the owner no alert: pending",
    ]);
  });
  test("herdr-core only: no Herdr can alert, so the ask succeeds and --wait waits for the answer", async () => {
    const { context: ctx, out } = context();
    const calls: string[] = [];
    const notified = {
      shown: false,
      available: false as const,
      reason: "No Herdr connection can show an owner alert here",
    };
    const transport: WorldCliTransport = async (command) => {
      calls.push(command);
      return command === "ask"
        ? {
            ok: true,
            recorded: true,
            notified,
            result: { id: "q-1", created: true },
          }
        : {
            ok: true,
            result: {
              id: "q-1",
              answer: calls.length > 2 ? { text: "a" } : undefined,
            },
          };
    };
    expect(
      await runWorldCommand(
        "ask",
        ["Wait for me?", "--options", "a,b", "--wait", "--json"],
        ctx,
        transport,
        false,
      ),
    ).toBe(0);
    expect(calls).toEqual(["ask", "ask get", "ask get"]);
    expect(JSON.parse(out[0]!)).toMatchObject({
      ok: true,
      recorded: true,
      notified,
      result: { answer: { text: "a" } },
    });
  });
  test("failed recording retains the single CLI fallback and exits unavailable", async () => {
    const { context: ctx, out } = context();
    const alerts: string[] = [];
    const transport: WorldCliTransport = async () => ({
      ok: false,
      code: "unavailable",
      recorded: false,
      notified: null,
      error: "storage is unavailable",
    });
    expect(
      await runWorldCommand(
        "ask",
        ["Ship?", "--json"],
        ctx,
        transport,
        false,
        (_title, body) => {
          alerts.push(body);
          return { shown: true, reason: "shown" };
        },
      ),
    ).toBe(WORLD_EXIT.failure);
    expect(alerts).toEqual([
      "Ship? (not recorded in World: storage is unavailable)",
    ]);
    expect(JSON.parse(out[0]!)).toMatchObject({
      recorded: false,
      notified: { shown: true },
      code: "unavailable",
    });
  });
  test("an unknown recording outcome can alert once but a confirmed stored ask never falls back", async () => {
    const { context: ctx, out } = context();
    let alerts = 0;
    const fallback = () => {
      alerts++;
      return { shown: true, reason: "shown" };
    };
    await runWorldCommand(
      "ask",
      ["Lost reply", "--json"],
      ctx,
      async () => ({ ok: false, code: "unavailable", error: "reply lost" }),
      false,
      fallback,
    );
    expect(alerts).toBe(1);
    expect(JSON.parse(out[0]!)).toMatchObject({
      code: "unavailable",
      recorded: null,
    });
    await runWorldCommand(
      "ask",
      ["Stored", "--json"],
      ctx,
      async () => ({
        ok: false,
        code: "not_delivered",
        recorded: true,
        notified: { shown: false, reason: "busy" },
        result: { id: "q-stored" },
      }),
      false,
      fallback,
    );
    expect(alerts).toBe(1);
  });
  test("default fallback uses the asking pane's Herdr command and reports the recording failure", async () => {
    const { context: ctx, out } = context();
    const calls: string[][] = [];
    ctx.runtime.env.HERDR_BIN_PATH = "herdr-fixture";
    ctx.captureCommand = (argv) => {
      calls.push(argv);
      return {
        code: 0,
        stdout: JSON.stringify({ result: { shown: true, reason: "shown" } }),
      };
    };
    expect(
      await runWorldCommand(
        "ask",
        ["Reach the owner?", "--json"],
        ctx,
        async () => ({
          ok: false,
          code: "unavailable",
          recorded: false,
          error: "service is stopped",
        }),
        false,
      ),
    ).toBe(WORLD_EXIT.failure);
    expect(calls[0]).toEqual([
      "herdr-fixture",
      "notification",
      "show",
      "pane w1:p1 asks",
      "--body",
      "Reach the owner? (not recorded in World: service is stopped)",
      "--sound",
      "request",
    ]);
    expect(JSON.parse(out[0]!)).toMatchObject({
      recorded: false,
      notified: { shown: true },
    });
  });
  test("temporary service alert failure preserves its retrying evidence without a CLI duplicate", async () => {
    const { context: ctx, out } = context();
    expect(
      await runWorldCommand(
        "ask",
        ["Deferred?", "--json"],
        ctx,
        async () => ({
          ok: true,
          recorded: true,
          retrying: true,
          notified: { shown: false, reason: "busy" },
          result: { id: "q-deferred" },
        }),
        false,
        () => {
          throw new Error("A stored ask must use its service intent");
        },
      ),
    ).toBe(WORLD_EXIT.not_delivered);
    expect(JSON.parse(out[0]!)).toMatchObject({
      recorded: true,
      retrying: true,
      code: "not_delivered",
    });
  });
  test("a repeated cause uses its retained service record", async () => {
    const { context: ctx, out } = context();
    const transport: WorldCliTransport = async () => ({
      ok: true,
      recorded: true,
      notified: null,
      result: { id: "q-1", question: "Ship?", at: 1 },
    });
    expect(
      await runWorldCommand(
        "ask",
        ["Ship?", "--key", "fixture", "--json"],
        ctx,
        transport,
        false,
      ),
    ).toBe(0);
    expect(JSON.parse(out[0]!)).toMatchObject({
      recorded: true,
      notified: null,
    });
  });
  test("--wait retains the service's stored and notified outcomes", async () => {
    const { context: ctx, out } = context();
    const transport: WorldCliTransport = async (command) =>
      command === "ask"
        ? {
            ok: true,
            recorded: true,
            notified: { shown: true, reason: "shown" },
            result: { id: "q-1", created: true },
          }
        : { ok: true, result: { id: "q-1", answer: { text: "Yes" } } };
    expect(
      await runWorldCommand(
        "ask",
        ["Ship?", "--json", "--wait"],
        ctx,
        transport,
        false,
      ),
    ).toBe(0);
    expect(JSON.parse(out[0]!)).toMatchObject({
      recorded: true,
      notified: { shown: true },
      result: { answer: { text: "Yes" } },
    });
  });
});

describe("endpoint diagnostics", () => {
  test("every token or endpoint error names the service and the token's source", async () => {
    const home = mkdtempSync(join(tmpdir(), "world-cli-endpoint-"));
    const data = join(home, "data");
    const secret = join(data, "session-secret.json");
    // The token is in World's vault; messages name it, never the old file.
    const source = `World's vault, ${join(data, "vault.json")}`;
    const transport = (url: string) => {
      const { context: ctx } = context();
      ctx.runtime.homeDir = home;
      ctx.runtime.env = { HERDR_WORLD_URL: url, HERDR_WORLD_DATA_DIR: data };
      return httpTransport(ctx);
    };
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: () => new Response("not json", { status: 500 }),
    });
    const answering = `http://127.0.0.1:${server.port}`;
    try {
      const missing = await transport(answering)("whoami", {});
      expect(missing.error).toContain(source);
      expect(missing.error).not.toContain("session-secret.json");
      expect(missing.error).toContain(answering);
      loadOrCreateSessionSecret(["synthetic-credential"], secret);
      const garbled = await transport(answering)("whoami", {});
      expect(garbled.error).toBe(
        `World service at ${answering} (token from ${source}) answered 500 without JSON`,
      );
      expect(
        (await transport(answering)("ask", { question: "Continue?" })).recorded,
      ).toBeNull();
      // Unreachable by construction: the test keeps this port bound for its
      // whole life and closes every connection before any reply. A freed port
      // could be bound again by another process before the request.
      const refusing = createServer((socket) => socket.destroy());
      await new Promise<void>((resolve) =>
        refusing.listen(0, "127.0.0.1", resolve),
      );
      try {
        const address = refusing.address();
        if (!address || typeof address === "string")
          throw new Error("missing refusing listener port");
        const gone = `http://127.0.0.1:${address.port}`;
        const unreachable = await transport(gone)("whoami", {});
        expect(unreachable.error).toStartWith(
          `World service not reachable at ${gone} (token from ${source}): `,
        );
        expect(
          (await transport(gone)("ask", { question: "Continue?" })).recorded,
        ).toBeNull();
      } finally {
        await new Promise((resolve) => refusing.close(resolve));
      }
    } finally {
      server.stop(true);
      rmSync(home, { recursive: true, force: true });
    }
  });
});

describe("an older release's data folder", () => {
  test("the CLI signs with its plain session key and leaves the folder exactly as it was", async () => {
    // A World of an older release still runs on this folder: it signs with
    // session-secret.json and answers its own CLI from it.
    const home = mkdtempSync(join(tmpdir(), "world-cli-older-"));
    const data = join(home, "data");
    const { sessionSecret } = writeLegacyVaultFixture(data);
    const before = folderSnapshot(data);
    const seen: string[] = [];
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: (request) => {
        seen.push(request.headers.get("authorization") ?? "");
        return Response.json({ ok: true, result: { id: "fixture" } });
      },
    });
    try {
      const { context: ctx } = context();
      ctx.runtime.homeDir = home;
      ctx.runtime.env = {
        HERDR_WORLD_URL: `http://127.0.0.1:${server.port}`,
        HERDR_WORLD_DATA_DIR: data,
      };
      expect((await httpTransport(ctx)("whoami", {})).ok).toBe(true);
      expect(seen).toEqual([`Bearer ${worldCliToken(sessionSecret)}`]);
      expect(readWorldCliToken(join(data, "session-secret.json"))).toBe(
        worldCliToken(sessionSecret),
      );
      // Nothing moved, removed or narrowed, and no vault made.
      expect(folderSnapshot(data)).toEqual(before);
    } finally {
      server.stop(true);
      rmSync(home, { recursive: true, force: true });
    }
  });
});

describe("a vault World can't open", () => {
  test("the CLI signs with the running World's stand-in, and without one says the way out", async () => {
    const home = mkdtempSync(join(tmpdir(), "world-cli-vault-"));
    const data = join(home, "data");
    mkdirSync(data, { recursive: true, mode: 0o700 });
    writeFileSync(join(data, "vault.json"), "{not json", { mode: 0o600 });
    const seen: string[] = [];
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: (request) => {
        seen.push(request.headers.get("authorization") ?? "");
        return Response.json({ ok: true, result: { id: "fixture" } });
      },
    });
    const url = `http://127.0.0.1:${server.port}`;
    const transport = () => {
      const { context: ctx } = context();
      ctx.runtime.homeDir = home;
      ctx.runtime.env = { HERDR_WORLD_URL: url, HERDR_WORLD_DATA_DIR: data };
      return httpTransport(ctx);
    };
    try {
      const missing = await transport()("whoami", {});
      expect(missing.error).toContain(
        "World's vault is unreadable; run `herdr-world vault show`",
      );
      expect(seen).toEqual([]);
      // The service starts: it signs with a stand-in, and so does the CLI.
      const secret = loadOrCreateSessionSecret(
        ["synthetic-credential"],
        join(data, "session-secret.json"),
      );
      expect((await transport()("whoami", {})).ok).toBe(true);
      expect(seen).toEqual([`Bearer ${worldCliToken(secret)}`]);
    } finally {
      server.stop(true);
      rmSync(home, { recursive: true, force: true });
    }
  });
});

describe("answer stdout acknowledgements", () => {
  const answered = {
    ok: true,
    actor: { label: "Fixture", verified: true },
    result: {
      id: "q-answer",
      question: "Proceed?",
      answer: {
        text: "Proceed",
        at: 1000,
        by: "owner",
        occurrence: "a-answer",
      },
      delivery: { answer: { occurrence: "a-answer", attempt: 0 } },
    },
  };
  test("acknowledges this exact answer only after stdout completion", async () => {
    const f = context();
    const order: string[] = [];
    const target = Object.assign(f.context, {
      output: async (line: string) => {
        order.push("write");
        await Promise.resolve();
        f.out.push(line);
        order.push("complete");
      },
    });
    const transport: WorldCliTransport = async (command, params) => {
      if (command === "ask get") return answered;
      expect(command).toBe("ask acknowledge");
      expect(params).toEqual({
        id: "q-answer",
        occurrence: "a-answer",
        attempt: 0,
      });
      order.push("ack");
      return { ok: true };
    };
    expect(
      await runWorldCommand(
        "ask",
        ["get", "q-answer", "--json"],
        target,
        transport,
        false,
      ),
    ).toBe(0);
    expect(order).toEqual(["write", "complete", "ack"]);
    expect(JSON.parse(f.out[0]!).result.answer.text).toBe("Proceed");
  });
  test("failed stdout sends no acknowledgement", async () => {
    const f = context();
    const commands: string[] = [];
    const target = Object.assign(f.context, {
      output: async () => {
        throw new Error("Broken output pipe");
      },
    });
    const transport: WorldCliTransport = async (command) => {
      commands.push(command);
      return answered;
    };
    expect(
      await runWorldCommand(
        "ask",
        ["get", "q-answer"],
        target,
        transport,
        false,
      ),
    ).toBe(1);
    expect(commands).toEqual(["ask get"]);
  });
  test("a lost acknowledgement does not fail an answer already written", async () => {
    const f = context();
    const commands: string[] = [];
    const transport: WorldCliTransport = async (command) => {
      commands.push(command);
      if (command === "ask acknowledge") throw new Error("Lost receipt");
      return answered;
    };
    expect(
      await runWorldCommand(
        "ask",
        ["get", "q-answer"],
        f.context,
        transport,
        true,
      ),
    ).toBe(0);
    expect(f.out).toEqual(["Proceed"]);
    expect(commands).toEqual(["ask get", "ask acknowledge"]);
    expect(f.err).toEqual([]);
  });
  test("wait uses the same post-output acknowledgement and legacy answers do not invent one", async () => {
    const f = context();
    const commands: string[] = [];
    const transport: WorldCliTransport = async (command) => {
      commands.push(command);
      return command === "ask"
        ? {
            ok: true,
            recorded: true,
            notified: { shown: true, reason: "shown" },
            result: { id: "q-answer", created: true },
          }
        : answered;
    };
    expect(
      await runWorldCommand(
        "ask",
        ["Proceed?", "--wait"],
        f.context,
        transport,
        true,
      ),
    ).toBe(0);
    expect(commands).toEqual(["ask", "ask get", "ask acknowledge"]);
    const old = context();
    const legacy: string[] = [];
    expect(
      await runWorldCommand(
        "ask",
        ["get", "q-old"],
        old.context,
        async (command) => {
          legacy.push(command);
          return {
            ...answered,
            result: {
              ...answered.result,
              answer: { text: "Old answer", at: 1000, by: "owner" },
            },
          };
        },
        true,
      ),
    ).toBe(0);
    expect(legacy).toEqual(["ask get"]);
  });
});
