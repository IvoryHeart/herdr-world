import { afterEach, expect, spyOn, test } from "bun:test";
import { join } from "node:path";
import {
  loadOrCreateSessionSecret,
  readWorldCliToken,
} from "../config/session-secret";
import { runCli } from "./index";
import { createTestCli, type TestCli } from "./test-context";
import { httpTransport, serviceEndpoint, WORLD_EXIT } from "./world";
import { shipyardTransport } from "./shipyard";

let cli: TestCli;
let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;
afterEach(() => {
  fetchSpy?.mockRestore();
  cli?.cleanup();
});

function fixture(tokenSource: "environment" | "data") {
  cli = createTestCli();
  const data = join(cli.home, "preview-data");
  cli.context.runtime.env.HERDR_WORLD_DATA_DIR = data;
  let token = "synthetic-cli-token";
  if (tokenSource === "environment") {
    cli.context.runtime.env.HERDR_WORLD_TOKEN = token;
  } else {
    const secret = join(data, "session-secret.json");
    loadOrCreateSessionSecret(["synthetic-credential"], secret);
    token = readWorldCliToken(secret)!;
  }
  // Every request is intercepted, including a regression to the default port.
  fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({ ok: true, result: {} }),
  );
  return { token };
}

test.each(["environment", "data"] as const)(
  "missing service settings refuse before HTTP with a token from %s",
  async (source) => {
    fixture(source);
    expect(() => serviceEndpoint(cli.context)).toThrow(
      "no World service settings",
    );
    const reply = await httpTransport(cli.context)("ask", {
      question: "Proceed?",
    });
    expect(reply).toMatchObject({
      ok: false,
      code: "unavailable",
      recorded: false,
    });
    expect(reply.error).toContain(cli.configPath);
    expect(reply.error).toContain("HERDR_WORLD_URL");
    await expect(shipyardTransport(cli.context, "list", {})).rejects.toThrow(
      "no World service settings",
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  },
);

test("ask reports missing settings without sending to a default instance", async () => {
  fixture("data");
  expect(await runCli(["ask", "Proceed?", "--json"], cli.context)).toBe(
    WORLD_EXIT.failure,
  );
  expect(JSON.parse(cli.output[0]!)).toMatchObject({
    ok: false,
    code: "unavailable",
    recorded: false,
    error: expect.stringContaining("HERDR_WORLD_URL"),
  });
  expect(fetchSpy).not.toHaveBeenCalled();
});

test("an empty World URL and no token still report missing settings first", async () => {
  fixture("environment");
  cli.context.runtime.env = { HERDR_WORLD_URL: "" };
  expect(() => serviceEndpoint(cli.context)).toThrow(
    "no World service settings",
  );
  expect(fetchSpy).not.toHaveBeenCalled();
});

test.each(["environment", "data"] as const)(
  "an explicit URL works without service settings with a token from %s",
  async (source) => {
    const { token } = fixture(source);
    cli.context.runtime.env.HERDR_WORLD_URL = "http://127.0.0.1:19051/";
    expect(await httpTransport(cli.context)("whoami", {})).toMatchObject({
      ok: true,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(String(url)).toBe("http://127.0.0.1:19051/api/world/cli");
    expect(new Headers(init?.headers).get("authorization")).toBe(
      `Bearer ${token}`,
    );
  },
);

test("existing service settings choose their configured port and token", async () => {
  const { token } = fixture("data");
  cli.writeConfig("HOST=127.0.0.1\nPORT=19052\n");
  expect(await httpTransport(cli.context)("whoami", {})).toMatchObject({
    ok: true,
  });
  expect(fetchSpy).toHaveBeenCalledTimes(1);
  const [url, init] = fetchSpy.mock.calls[0]!;
  expect(String(url)).toBe("http://127.0.0.1:19052/api/world/cli");
  expect(new Headers(init?.headers).get("authorization")).toBe(
    `Bearer ${token}`,
  );
});

test("an explicit World URL overrides an existing service address", async () => {
  fixture("data");
  cli.writeConfig("HOST=127.0.0.1\nPORT=19052\n");
  cli.context.runtime.env.HERDR_WORLD_URL = "http://127.0.0.1:19053";
  expect(await httpTransport(cli.context)("whoami", {})).toMatchObject({
    ok: true,
  });
  expect(fetchSpy).toHaveBeenCalledTimes(1);
  expect(String(fetchSpy.mock.calls[0]![0])).toBe(
    "http://127.0.0.1:19053/api/world/cli",
  );
});
