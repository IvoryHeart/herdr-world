import { expect, test } from "bun:test";
import { publishedProfiles } from "../../../shared/worldProfiles";
import { PROFILE_MAY_HAVE_CHANGED, profileLinkFor } from "./profileLink";

// What World publishes for three launched terminals on one host.
const connection = (panes: string[]) => ({
  connection_id: "local",
  generation: 1,
  stale: false,
  actionable: true,
  snapshot: { panes: panes.map((terminal_id) => ({ terminal_id })) },
});
const profiles = publishedProfiles(
  {
    profiles: [
      { id: "p-builder", name: "Builder", chime: null, town_master: false },
    ],
    assignments: [
      { connection_id: "local", terminal_id: "t1", profile_id: "p-builder" },
      { connection_id: "local", terminal_id: "t2", profile_id: "p-gone" },
      {
        connection_id: "local",
        terminal_id: "t3",
        profile_id: "builder",
        profile_name: "Remote Builder",
      },
    ],
    town_master: null,
  },
  [connection(["t1", "t2", "t3"])],
);

test("the agent-settings link edits the profile an agent was launched from", () => {
  expect(profileLinkFor(profiles, "local", "t1")).toEqual({
    profileId: "p-builder",
    label: "Edit profile · Builder",
    // No launch receipt yet: the profile is shown as it is now.
    changed: PROFILE_MAY_HAVE_CHANGED,
  });
  // Unassigned terminal, an assignment to a deleted profile, another host,
  // no terminal and nothing published all fall back to the editor.
  for (const [conn, term, published] of [
    ["local", "t9", profiles],
    ["local", "t2", profiles],
    ["remote", "t1", profiles],
    ["local", undefined, profiles],
    ["local", "t1", null],
  ] as const)
    expect(profileLinkFor(published, conn, term)).toEqual({
      label: "Profiles…",
    });
});

test("an assignment from another World keeps its recorded name without an editor target", () => {
  expect(profileLinkFor(profiles, "local", "t3")).toEqual({
    label: "Profile · Remote Builder",
    changed: PROFILE_MAY_HAVE_CHANGED,
  });
});

test("World publishes only the terminals its topology carries", () => {
  const unpublished = publishedProfiles(
    {
      profiles: [],
      assignments: [
        { connection_id: "local", terminal_id: "t1", profile_id: "p" },
      ],
      town_master: { connection_id: "local", terminal_id: "t1" },
    },
    [connection([])],
  );
  expect(unpublished.agents).toEqual([]);
  expect(unpublished.town_master).toEqual({
    connection_id: "local",
    terminal_id: "t1",
  });
});
