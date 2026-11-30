import { expect, test } from "bun:test";
import { cliCommands, topLevelHelp } from "./index";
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
