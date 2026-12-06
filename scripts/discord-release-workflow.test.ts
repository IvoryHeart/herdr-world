import { expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

type Step = {
  name?: string;
  uses?: string;
  run: string;
  env: Record<string, string>;
};
type Workflow = {
  on: unknown;
  permissions: unknown;
  jobs: Record<
    string,
    { "runs-on": string; "timeout-minutes": number; steps: Step[] }
  >;
};

const workflow = Bun.YAML.parse(
  readFileSync(".github/workflows/discord-release.yml", "utf8"),
) as Workflow;
const job = workflow.jobs.announce!;
const step = job.steps[0]!;

const release = Bun.YAML.parse(
  readFileSync(".github/workflows/release.yml", "utf8"),
) as {
  jobs: Record<
    string,
    {
      name?: string;
      needs?: string | string[];
      permissions?: unknown;
      uses?: string;
      with?: Record<string, string>;
      secrets?: Record<string, string>;
      outputs?: Record<string, string>;
      steps?: { id?: string; uses?: string }[];
    }
  >;
};

test("the Discord post starts from a release a person publishes or from Release, with no permissions or checkout", () => {
  expect(workflow.on).toEqual({
    release: { types: ["published"] },
    workflow_call: {
      inputs: {
        tag: { type: "string", required: true },
        url: { type: "string", required: true },
        prerelease: { type: "boolean", required: true },
      },
      secrets: { DISCORD_RELEASES_WEBHOOK: { required: false } },
    },
  });
  expect(workflow.permissions).toEqual({});
  expect(Object.keys(workflow.jobs)).toEqual(["announce"]);
  expect(job["runs-on"]).toBe("ubuntu-latest");
  expect(job["timeout-minutes"]).toBeLessThanOrEqual(5);
  expect(job.steps).toHaveLength(1);
  expect(step.uses).toBeUndefined();
  // Only the tag, URL and prerelease flag; never the release body.
  expect(step.env).toEqual({
    WEBHOOK: "${{ secrets.DISCORD_RELEASES_WEBHOOK }}",
    TAG: "${{ github.event_name == 'release' && github.event.release.tag_name || inputs.tag }}",
    URL: "${{ github.event_name == 'release' && github.event.release.html_url || inputs.url }}",
    PRERELEASE:
      "${{ github.event_name == 'release' && github.event.release.prerelease || inputs.prerelease }}",
  });
  expect(step.run).not.toContain("${{");
});

test("Release calls the Discord post only after GitHub has the release, stable and prerelease alike", () => {
  // Releases published with the workflow token start no release event.
  const publish = release.jobs.publish!;
  const created = publish.steps!.find((s) =>
    s.uses?.startsWith("softprops/action-gh-release@"),
  )!;
  expect(created.id).toBe("release");
  expect(publish.outputs?.url).toBe("${{ steps.release.outputs.url }}");
  expect(release.jobs.discord).toEqual({
    name: "Post the release to Discord",
    needs: "publish",
    permissions: {},
    uses: "./.github/workflows/discord-release.yml",
    with: {
      tag: "${{ github.ref_name }}",
      url: "${{ needs.publish.outputs.url }}",
      prerelease: "${{ contains(github.ref_name, '-rc.') }}",
    },
    secrets: {
      DISCORD_RELEASES_WEBHOOK: "${{ secrets.DISCORD_RELEASES_WEBHOOK }}",
    },
  });
  // An announcement problem never blocks the channels' release result.
  for (const [name, other] of Object.entries(release.jobs))
    if (name !== "discord")
      expect([other.needs ?? []].flat()).not.toContain("discord");
});

function post(env: Record<string, string>) {
  const directory = mkdtempSync(join(tmpdir(), "discord-release-"));
  try {
    const bin = join(directory, "bin");
    const curl = join(bin, "curl");
    mkdirSync(bin);
    writeFileSync(
      curl,
      `#!/usr/bin/env bash\nprintf '%s\\n' "$@" > "${directory}/args"\ncat > "${directory}/body"\n`,
    );
    chmodSync(curl, 0o755);
    const result = Bun.spawnSync(["bash", "-e", "-c", step.run], {
      cwd: directory,
      env: { PATH: `${bin}:${process.env.PATH}`, ...env },
    });
    const read = (name: string) => {
      const path = join(directory, name);
      return existsSync(path) ? readFileSync(path, "utf8") : null;
    };
    return {
      exitCode: result.exitCode,
      output: `${result.stdout}${result.stderr}`,
      args: read("args"),
      body: read("body"),
    };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const event = {
  WEBHOOK: "https://discord.example/api/webhooks/1/secret",
  URL: "https://github.example/world/releases/tag/v1.2.3",
};

test("a release posts its tag and URL without mentions or printing the webhook", () => {
  const sent = post({ ...event, TAG: "v1.2.3", PRERELEASE: "false" });
  expect(sent.exitCode).toBe(0);
  expect(JSON.parse(sent.body!)).toEqual({
    content: `Herdr World v1.2.3 is out: ${event.URL}`,
    allowed_mentions: { parse: [] },
  });
  expect(sent.args!.split("\n")).toContain(event.WEBHOOK);
  expect(sent.output).not.toContain(event.WEBHOOK);
});

test("a prerelease says so, and a hostile tag stays inert JSON text", () => {
  const tag = 'v1.2.3-rc.1" @everyone $(touch pwned)';
  const sent = post({ ...event, TAG: tag, PRERELEASE: "true" });
  expect(sent.exitCode).toBe(0);
  expect(sent.args).not.toContain("pwned");
  expect(JSON.parse(sent.body!)).toEqual({
    content: `Herdr World ${tag} (prerelease) is out: ${event.URL}`,
    allowed_mentions: { parse: [] },
  });
});

test("without the webhook secret (forks) it skips without failing or posting", () => {
  const sent = post({
    ...event,
    WEBHOOK: "",
    TAG: "v1.2.3",
    PRERELEASE: "false",
  });
  expect(sent.exitCode).toBe(0);
  expect(sent.args).toBeNull();
  expect(sent.output).toContain("skipping");
});
