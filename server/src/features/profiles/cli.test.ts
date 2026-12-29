import { expect, test } from "bun:test";
import { STARTER_PROFILES } from "../../../../shared/agentProfile";
import { savedAgent } from "./register";

test("profiles shows a saved agent without its role and brief", () => {
  const profile = {
    ...STARTER_PROFILES[0]!,
    role: "private role",
    brief: "private brief",
    home_room: "private room",
  };
  const shown = savedAgent(profile);
  expect(shown).toMatchObject({
    name: profile.name,
    harness: profile.harness,
    look: profile.look,
  });
  expect(JSON.stringify(shown)).not.toContain("private");
});
