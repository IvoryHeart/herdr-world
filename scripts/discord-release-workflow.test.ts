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

test("the Discord post starts only from a published release, with no permissions or checkout", () => {
  expect(workflow.on).toEqual({ release: { types: ["published"] } });
  expect(workflow.permissions).toEqual({});
  expect(Object.keys(workflow.jobs)).toEqual(["announce"]);
  expect(job["runs-on"]).toBe("ubuntu-latest");
  expect(job["timeout-minutes"]).toBeLessThanOrEqual(5);
  expect(job.steps).toHaveLength(1);
  expect(step.uses).toBeUndefined();
  // Only the tag, URL and prerelease flag of the event; never the release body.
  expect(step.env).toEqual({
    WEBHOOK: "${{ secrets.DISCORD_RELEASES_WEBHOOK }}",
    TAG: "${{ github.event.release.tag_name }}",
    URL: "${{ github.event.release.html_url }}",
    PRERELEASE: "${{ github.event.release.prerelease }}",
  });
  expect(step.run).not.toContain("${{");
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

const release = {
  WEBHOOK: "https://discord.example/api/webhooks/1/secret",
  URL: "https://github.example/world/releases/tag/v1.2.3",
};

test("a release posts its tag and URL without mentions or printing the webhook", () => {
  const sent = post({ ...release, TAG: "v1.2.3", PRERELEASE: "false" });
  expect(sent.exitCode).toBe(0);
  expect(JSON.parse(sent.body!)).toEqual({
    content: `Herdr World v1.2.3 is out: ${release.URL}`,
    allowed_mentions: { parse: [] },
  });
  expect(sent.args!.split("\n")).toContain(release.WEBHOOK);
  expect(sent.output).not.toContain(release.WEBHOOK);
});

test("a prerelease says so, and a hostile tag stays inert JSON text", () => {
  const tag = 'v1.2.3-rc.1" @everyone $(touch pwned)';
  const sent = post({ ...release, TAG: tag, PRERELEASE: "true" });
  expect(sent.exitCode).toBe(0);
  expect(sent.args).not.toContain("pwned");
  expect(JSON.parse(sent.body!)).toEqual({
    content: `Herdr World ${tag} (prerelease) is out: ${release.URL}`,
    allowed_mentions: { parse: [] },
  });
});

test("without the webhook secret (forks) it skips without failing or posting", () => {
  const sent = post({
    ...release,
    WEBHOOK: "",
    TAG: "v1.2.3",
    PRERELEASE: "false",
  });
  expect(sent.exitCode).toBe(0);
  expect(sent.args).toBeNull();
  expect(sent.output).toContain("skipping");
});
