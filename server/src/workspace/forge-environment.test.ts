import { test, expect } from "bun:test";
import { forgeEnvironment, forgeGuard } from "./forge-environment";
import { shQuote } from "../utils/process-utils";

test("forge credentials stay on the configured host, including discovery and SSH", () => {
  const env = {
    GH_HOST: "git.example.org",
    GH_TOKEN: "fixture",
    GITHUB_ENTERPRISE_TOKEN: "fixture",
    GITLAB_TOKEN: "fixture",
  };
  expect(forgeEnvironment("github.com", env)).toEqual({ GH_HOST: env.GH_HOST });
  expect(forgeEnvironment("git.example.org", env).GH_TOKEN).toBe("fixture");
  expect(forgeEnvironment(undefined, env)).toEqual({ GH_HOST: env.GH_HOST });
  for (const host of [undefined, "github.com", "git.example.org"]) {
    const guard = forgeGuard(host, shQuote);
    const reply = Bun.spawnSync(
      [
        "sh",
        "-c",
        guard + ' printf "%s" "$GH_TOKEN$GITHUB_ENTERPRISE_TOKEN$GITLAB_TOKEN"',
      ],
      { env },
    );
    expect(reply.exitCode).toBe(0);
    expect(reply.stdout.toString()).toBe(
      host === env.GH_HOST ? "fixturefixture" : "",
    );
  }
});
