import { describe, expect, test } from "bun:test";
import { interestKey } from "../../../shared/interest";
import {
  DEFAULT_INTEREST_DESCRIPTION,
  NO_INTEREST,
  type WorldInterest,
} from "../../../shared/worldInterest";
import type { WorldRuntimeState } from "./runtimeStore";
import { agentInterest, createAgentInterestReader } from "./useAgentInterest";

const published: WorldInterest = {
  terminals: {
    [interestKey("conn-a", "term_1")]: {
      value: "muted",
      description: "Muted",
      override: "muted",
    },
    [interestKey("conn-a", "term_2")]: {
      value: "focused",
      description: "Focused · from Chat",
    },
  },
  groups: { chat: "focused" },
  any_focused: true,
};

describe("agent interest as World publishes it", () => {
  test("an agent the publication does not list is watched by default", () => {
    const interest = agentInterest(published);
    expect(interest.interestOf("conn-a", "term_1")).toBe("muted");
    expect(interest.overrideOf("conn-a", "term_1")).toBe("muted");
    expect(interest.interestOf("conn-a", "term_2")).toBe("focused");
    expect(interest.overrideOf("conn-a", "term_2")).toBeNull();
    expect(interest.descriptionOf("conn-a", "term_2")).toBe(
      "Focused · from Chat",
    );
    expect(interest.interestOf("conn-a", "term_3")).toBe("watching");
    expect(interest.descriptionOf("conn-a", "term_3")).toBe(
      DEFAULT_INTEREST_DESCRIPTION,
    );
    expect(interest.anyFocused).toBe(true);
    expect(agentInterest(NO_INTEREST).anyFocused).toBe(false);
  });

  test("the reader keeps one value per published object and derives nothing", () => {
    let state = { interest: published } as WorldRuntimeState;
    const reader = createAgentInterestReader({
      get: () => state,
      subscribe: () => () => true,
    });
    const first = reader.get();
    // Another publication that kept the interest object keeps the value.
    state = { ...state };
    expect(reader.get()).toBe(first);
    state = {
      ...state,
      interest: { ...published, any_focused: false },
    };
    expect(reader.get()).not.toBe(first);
    expect(reader.get().anyFocused).toBe(false);
    // A replica without published interest watches every agent.
    state = {} as WorldRuntimeState;
    expect(reader.get().interestOf("conn-a", "term_1")).toBe("watching");
  });
});
