import { expect, test } from "bun:test";
import {
  DEFAULT_OFFICE_PREFERENCES,
  OFFICE_PREFERENCES_KEY,
  writeOfficePreferences,
} from "../officePreferences";
import { migrateLegacyTownMaster } from "./legacyTownMaster";

function storage(value: unknown = { townMaster: "lead", townCalm: true }) {
  let raw = JSON.stringify(value);
  let refused = false;
  return {
    getItem: () => raw,
    setItem(key: string, value: string) {
      expect(key).toBe(OFFICE_PREFERENCES_KEY);
      if (refused) throw new Error("storage refused");
      raw = value;
    },
    value: () => JSON.parse(raw),
    refuse: () => {
      refused = true;
    },
  };
}

test("a legacy name is uploaded to World once, consumed before it is sent, other preferences kept", async () => {
  const saved = storage({ townMaster: " LEAD ", townCalm: true });
  const sent: unknown[] = [];
  const claim = async (name: unknown) => {
    expect(saved.value()).not.toHaveProperty("townMaster");
    sent.push(name);
    return "assigned" as const;
  };
  await migrateLegacyTownMaster(saved, claim);
  await migrateLegacyTownMaster(saved, claim);
  // World, not the browser, matches the name to an agent.
  expect(sent).toEqual([" LEAD "]);
  expect(saved.value()).toEqual({ townCalm: true });
});

test.each(["held", "invalid"] as const)(
  "World's %s answer forgets the name",
  async (outcome) => {
    const saved = storage();
    await migrateLegacyTownMaster(saved, async () => outcome);
    expect(saved.value()).toEqual({ townCalm: true });
  },
);

test("a name World cannot match to one agent yet is kept for a later observation", async () => {
  const saved = storage();
  const outcomes = ["unmatched", "assigned"] as const;
  let calls = 0;
  const claim = async () => outcomes[calls++]!;
  await migrateLegacyTownMaster(saved, claim);
  expect(saved.value().townMaster).toBe("lead");
  await migrateLegacyTownMaster(saved, claim);
  expect(calls).toBe(2);
  expect(saved.value()).not.toHaveProperty("townMaster");
});

test.each([null, "", "  ", 42, "x".repeat(65)])(
  "invalid legacy value %j is forgotten without being sent",
  async (townMaster) => {
    const saved = storage({ townMaster });
    let calls = 0;
    await migrateLegacyTownMaster(saved, async () => {
      calls++;
      return "assigned";
    });
    expect(calls).toBe(0);
    expect(saved.value()).not.toHaveProperty("townMaster");
  },
);

test("no explicit legacy preference never sends a guess", async () => {
  let calls = 0;
  await migrateLegacyTownMaster(storage({ townCalm: true }), async () => {
    calls++;
    return "assigned";
  });
  expect(calls).toBe(0);
});

test("a pending migration survives edits to other preferences; refused consumption never sends", async () => {
  const saved = storage();
  writeOfficePreferences(saved, {
    ...DEFAULT_OFFICE_PREFERENCES,
    townCalm: false,
  });
  expect(saved.value().townMaster).toBe("lead");
  saved.refuse();
  let calls = 0;
  await migrateLegacyTownMaster(saved, async () => {
    calls++;
    return "assigned";
  });
  expect(calls).toBe(0);
  expect(saved.value().townMaster).toBe("lead");
});

test.each(["failure before write", "lost reply after write"])(
  "%s never replays the migration or restores the retired preference",
  async (failure) => {
    const saved = storage();
    let calls = 0;
    const claim = async (): Promise<null> => {
      calls++;
      throw new Error(failure);
    };
    await expect(migrateLegacyTownMaster(saved, claim)).rejects.toThrow(
      failure,
    );
    await migrateLegacyTownMaster(saved, claim);
    expect(calls).toBe(1);
    expect(saved.value()).not.toHaveProperty("townMaster");
  },
);
