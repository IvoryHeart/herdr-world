import { expect, test } from "bun:test";
import { createTownLookResolver } from "../spatial/look";
import { STARTER_PROFILES } from "../../../../shared/agentProfile";
import type { TerminalAppearance } from "../../../../shared/worldAppearance";
import { townLookOf } from "../agentProfiles";
import type { OfficeAgent } from "../herdrOfficeProjection";
import { townLookFor } from "../spatial/look";

test("Town draws the look World published, stable between frames, else the default for its key", () => {
  const profile = STARTER_PROFILES[0]!;
  const agent = {
    currentTerminalRef: { connectionId: "alpha", nativeId: "terminal-1" },
  } as OfficeAgent;
  let looks: Record<string, TerminalAppearance> = {
    "alpha\u0000terminal-1": {
      colour: null,
      look: profile.look,
      profile_id: profile.id,
      avatar: null,
      status_text: null,
    },
  };
  const resolve = createTownLookResolver(() => looks),
    shown = resolve(agent, "agent-1");
  expect(shown).toEqual(townLookOf(profile.look));
  expect(resolve(agent, "agent-1")).toBe(shown);
  // A new publication with the same look keeps the drawn look.
  looks = { "alpha\u0000terminal-1": { ...looks["alpha\u0000terminal-1"]! } };
  expect(resolve(agent, "agent-1")).toBe(shown);
  // World published none: the default for the agent's key.
  looks = {
    "alpha\u0000terminal-1": {
      colour: null,
      look: null,
      profile_id: null,
      avatar: null,
      status_text: null,
    },
  };
  expect(resolve(agent, "agent-1")).toEqual(townLookFor("agent-1"));
  expect(resolve(undefined, "agent-2")).toEqual(townLookFor("agent-2"));
});
