import type { Database } from "bun:sqlite";
import { isDeepStrictEqual } from "node:util";
import {
  type AgentProfile,
  ORIGINAL_REVIEWER_HARNESS,
  storedProfile,
} from "../../../shared/agentProfile";

// The shipped profile before schema 20. Keep this baseline fixed when starters change.
const previousReviewer: AgentProfile = {
  id: "reviewer",
  name: "Reviewer",
  starter: true,
  harness: ORIGINAL_REVIEWER_HARNESS,
  model: "",
  effort: "high",
  permission: "on-request",
  role: "You review pull requests for correctness first, then simplicity. Report findings as P1 to P3 with a failing scenario for each. You never push to the branch you review.",
  skills: ["code-review"],
  mcp_servers: [],
  tools: ["Read", "Grep", "Glob", "Bash"],
  brief: `# Brief: {{task}}

You are \`{{name}}\`, started by {{spawned_by}} in {{room}}.
Follow the repository's AGENTS.md.

## Task
{{task}}`,
  send_brief: true,
  home_room: "",
  color: "purple",
  chime: null,
  town_master: false,
  look: {
    skin: "#e3ad80",
    hair: "#ece4da",
    hair_style: "short",
    outfit: "coat",
    shirt: "#f1efe6",
    pants: "#30404a",
    accessory: "glasses",
  },
};

export function refreshFactoryReviewer(profile: AgentProfile): AgentProfile {
  return isDeepStrictEqual(profile, previousReviewer)
    ? { ...profile, skills: [] }
    : profile;
}

export function migrateFactoryReviewer(db: Database) {
  const row = db
    .query<{ body: string }, []>(
      "SELECT body FROM agent_profiles WHERE id='reviewer'",
    )
    .get();
  if (!row) return;
  const previous = storedProfile(JSON.parse(row.body));
  if (refreshFactoryReviewer(previous) === previous) return;
  db.exec(`
    UPDATE agent_profiles SET body=json_set(body,'$.skills',json('[]')) WHERE id='reviewer';
    UPDATE profile_store_meta SET revision=revision+1 WHERE singleton=1;
  `);
}
