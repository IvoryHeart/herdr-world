import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import serverPackage from "../server/package.json";
import { assertNoHighlightDeprecations } from "./testing/ranger-catalogue";

test("standalone Ranger loads the real catalogue without highlight.js deprecations", async () => {
  const root = await mkdtemp(join(tmpdir(), "world-ranger-catalogue-"));
  const home = join(root, "home");
  const credentials = join(home, "ranger");
  const binary = join(
    root,
    process.platform === "win32" ? "herdr-world.exe" : "herdr-world",
  );
  async function run(argv: string[], env?: NodeJS.ProcessEnv) {
    const child = Bun.spawn(argv, {
      cwd: root,
      env,
      stdout: "pipe",
      stderr: "pipe",
      timeout: 30_000,
      killSignal: "SIGKILL",
    });
    const [code, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    expect(code, stderr).toBe(0);
    return { stdout, stderr };
  }
  try {
    await mkdir(join(root, "public"));
    await mkdir(join(root, "src/storage"), { recursive: true });
    await mkdir(credentials, { recursive: true });
    await Bun.write(join(root, "public/index.html"), "catalogue fixture");
    await Bun.write(join(root, "src/storage/world-worker.ts"), "export {};");
    await Bun.write(
      join(credentials, "auth.json"),
      JSON.stringify({
        anthropic: { type: "api_key", key: "synthetic-local-key" },
      }),
    );
    await Bun.write(
      join(root, "src/index.ts"),
      `
import { createPiDriver } from ${JSON.stringify(fileURLToPath(new URL("../server/src/assistant/pi-driver.ts", import.meta.url)))};
console.log(JSON.stringify({ standalone: Bun.isStandaloneExecutable }));
if (process.argv[2] === "catalogue") {
  const driver = createPiDriver(process.argv[3]);
  try {
    console.log(JSON.stringify(await driver.catalog("assistant")));
    console.warn("unrelated warning probe");
  } finally { await driver.dispose(); }
}
`,
    );
    // Use the shipped compile flags and default SDK loader, without a listener.
    await Bun.write(
      join(root, "package.json"),
      JSON.stringify({ scripts: { compile: serverPackage.scripts.compile } }),
    );
    await run([process.execPath, "run", "compile"]);
    const env = {
      HOME: home,
      USERPROFILE: home,
      APPDATA: join(home, "AppData/Roaming"),
      PI_CODING_AGENT_DIR: join(home, "pi"),
      SystemRoot: process.env.SystemRoot,
    };
    const startup = await run([binary], env);
    expect(JSON.parse(startup.stdout)).toEqual({ standalone: true });
    expect(startup.stderr).toBe("");
    const catalogue = await run([binary, "catalogue", credentials], env);
    const rows = catalogue.stdout
      .split("\n")
      .filter((line) => line.startsWith("{"))
      .map((line) => JSON.parse(line));
    expect(rows[0]).toEqual({ standalone: true });
    expect(rows[1].providers).toContainEqual(
      expect.objectContaining({ id: "anthropic", configured: true }),
    );
    expect(rows[1].models.length).toBeGreaterThan(0);
    expect(
      rows[1].models.every(
        (model: { provider: string }) => model.provider === "anthropic",
      ),
    ).toBe(true);
    expect(catalogue.stderr).toContain("unrelated warning probe");
    assertNoHighlightDeprecations(`${catalogue.stdout}\n${catalogue.stderr}`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 45_000);
