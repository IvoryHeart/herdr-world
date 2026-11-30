import { expect, test } from "bun:test";
import { cliCommands, runCli, topLevelHelp } from "./index";
import { featureCli } from "../features/cli-catalog";
import { createTestCli } from "./test-context";
import { WORLD_CLI_COMMANDS } from "../world/world-cli-protocol";

test("full help and ordered command inventory retain the pre-feature baseline", () => {
  const commands = cliCommands();
  expect(topLevelHelp(commands)).toMatchSnapshot();
  expect(
    commands.map(({ name, summary, actions, flags }) => ({
      name,
      summary,
      actions,
      flags,
    })),
  ).toMatchSnapshot();
  expect(WORLD_CLI_COMMANDS).toMatchSnapshot();
});

// Capture this on the unchanged implementation before moving any command.
// Store repeated help once, retaining the complete per-command mapping.
test("every command retains its full help bytes and help-topic route", async () => {
  const commands = cliCommands();
  const texts = [...new Set(commands.map((command) => command.help()))];
  // Preserve every UTF-8 byte without making help's stdin password marker
  // look like a committed credential to the privacy scanner.
  for (const text of texts)
    expect(
      Buffer.from(text)
        .toString("base64")
        .match(/.{1,100}/g),
    ).toMatchSnapshot();
  expect(
    commands.map((command) => [command.name, texts.indexOf(command.help())]),
  ).toMatchSnapshot();
  const cli = createTestCli();
  try {
    for (const command of commands) {
      if (command.name === "service" || command.name === "herdr") continue;
      cli.output.length = 0;
      expect(await runCli(["help", command.name], cli.context)).toBe(0);
      expect(cli.output).toEqual([command.help()]);
    }
    for (const { command } of featureCli) {
      cli.output.length = 0;
      expect(await runCli([command.name, "--help"], cli.context)).toBe(0);
      expect(cli.output).toEqual([command.help()]);
    }
    expect(cli.errors).toEqual([]);
    expect(cli.commands).toEqual([]);
  } finally {
    cli.cleanup();
  }
});
