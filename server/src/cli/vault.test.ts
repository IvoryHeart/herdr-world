import { afterEach, describe, expect, test } from "bun:test";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadOrCreateSessionSecret } from "../config/session-secret";
import { EXIT_FAILURE, EXIT_OK } from "./command";
import { runCli } from "./index";
import { createTestCli, type TestCli } from "./test-context";

let cli: TestCli;
afterEach(() => cli?.cleanup());

const dataFolder = (testCli: TestCli) =>
  join(testCli.home, ".config", "herdr-world");

describe("herdr-world vault", () => {
  test("reports a vault World can't open and sets it aside only when asked", async () => {
    cli = createTestCli();
    cli.writeConfig("HOST=127.0.0.1\n");
    const vaultPath = join(dataFolder(cli), "vault.json");
    writeFileSync(vaultPath, "{damaged", { mode: 0o600 });

    expect(await runCli(["vault", "show"], cli.context)).toBe(EXIT_FAILURE);
    expect(cli.output.join("\n")).toContain("can't open its vault");
    expect(cli.output.join("\n")).toContain("herdr-world vault reset");

    cli.output.length = 0;
    await runCli(["auth", "show"], cli.context);
    expect(cli.output.join("\n")).toContain("which World can't open");
    expect(cli.output.join("\n")).not.toContain("auth rotate");
    // Reading never changes it.
    expect(readFileSync(vaultPath, "utf8")).toBe("{damaged");

    cli.output.length = 0;
    expect(await runCli(["vault", "reset", "--no-restart"], cli.context)).toBe(
      EXIT_OK,
    );
    expect(existsSync(vaultPath)).toBe(false);
    expect(
      readFileSync(join(dataFolder(cli), "vault.unreadable-1.json"), "utf8"),
    ).toBe("{damaged");
    expect(cli.output.join("\n")).toContain("vault.unreadable-1.json");

    // Nothing left to set aside: an empty or open vault is never reset.
    cli.errors.length = 0;
    expect(await runCli(["vault", "reset", "--no-restart"], cli.context)).toBe(
      EXIT_FAILURE,
    );
    expect(cli.errors.join("\n")).toContain("nothing was set aside");
    cli.output.length = 0;
    expect(await runCli(["vault", "show", "--json"], cli.context)).toBe(
      EXIT_OK,
    );
    expect(JSON.parse(cli.output.join("\n"))).toMatchObject({
      backend: "file",
      state: "open",
      secrets: [],
    });
  });

  test("the CLI names what works when World can't open the vault holding its token", async () => {
    cli = createTestCli();
    cli.writeConfig("HOST=127.0.0.1\n");
    // A restored folder without vault.key: World can't open the vault. (Made
    // elsewhere: this process keeps a key it read once.)
    const elsewhere = join(cli.home, "elsewhere");
    loadOrCreateSessionSecret(["key"], join(elsewhere, "session-secret.json"));
    copyFileSync(
      join(elsewhere, "vault.json"),
      join(dataFolder(cli), "vault.json"),
    );

    for (const command of [["ls"], ["open"], ["pair"]]) {
      cli.errors.length = 0;
      cli.output.length = 0;
      expect(await runCli(command, cli.context)).toBe(EXIT_FAILURE);
      const said = [...cli.errors, ...cli.output].join("\n");
      expect(said).toContain("can't open its vault");
      expect(said).toContain("herdr-world vault show");
      expect(said).toContain("herdr-world vault reset");
      expect(said).toContain("Put the vault's key back");
      expect(said).not.toContain("start the World service once");
    }
  });
});
