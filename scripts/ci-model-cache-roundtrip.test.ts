import {
  verificationJobs,
  modelPartScope,
  verificationGroup,
} from "./ci-model-plan";
import { cacheOnlyGroupsUnchanged, scopeModelGroups } from "./ci-model-scope";
import {
  spaceAdmissionOrders,
  spaceAdmissionPart,
} from "../quint/space-admission-parts";
import { expect, spyOn, test } from "bun:test";
import { execFileSync } from "node:child_process";
import {
  mkdir,
  cp,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { verificationModels } from "../quint/models";
import { lockedQuintVersion } from "./verification-setup";
import {
  modelCache,
  modelCacheKey,
  readReusedBundle,
  type ModelBundle,
} from "./ci-model-cache";
import {
  aggregateCIShards,
  verificationShard,
  type Shard,
} from "./ci-verification";
import {
  fingerprintInputs,
  type VerificationManifest,
} from "./verification-evidence";
import limits from "../tools/quint/model-resources.json";
import checker from "../tools/quint/checker.json";

test("cached groups survive unrelated revisions and aggregate with origin receipts; substituted artifacts fail", async () => {
  const root = await mkdtemp(resolve(tmpdir(), "model-cache-roundtrip-"));
  const output = spyOn(console, "info").mockImplementation(() => {});
  const previousOutput = process.env.GITHUB_OUTPUT;
  const previousRun = process.env.GITHUB_RUN_ID;
  const previousAttempt = process.env.GITHUB_RUN_ATTEMPT;
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  const write = async (path: string, value: unknown) => {
    await mkdir(resolve(root, path, ".."), { recursive: true });
    await writeFile(
      resolve(root, path),
      typeof value === "string" ? value : JSON.stringify(value),
    );
  };
  try {
    process.env.GITHUB_OUTPUT = resolve(root, "outputs");
    process.env.GITHUB_RUN_ID = "current-run";
    process.env.GITHUB_RUN_ATTEMPT = "1";
    git("init", "-q");
    git("config", "user.name", "Example");
    git("config", "user.email", "example@example.invalid");
    await write(".gitignore", ".agents/\noutputs\n");
    await write("package.json", "{}");
    await write("quint/run.ts", "export {}; ");
    for (const model of verificationModels)
      await write(`quint/${model}.qnt`, "model");
    await write("web/unrelated.ts", "before");
    git("add", ".");
    git("commit", "-qm", "source");
    const sourceInputs = await fingerprintInputs(
      root,
      git("ls-files").split("\n"),
    );
    // A real constrained run leaves a cancellation-control readiness directory
    // alongside the supervisor's resource reports. It is not shard evidence.
    await write(
      ".agents/verification/resources/cancellation-control/ready.json",
      [123],
    );
    const sourceRevision = git("rev-parse", "HEAD");
    for (const index of verificationJobs.map((_, index) => index + 1)) {
      const key = await modelCacheKey(root, index);
      const path = `.agents/verification/runs/ci-shard-${index}-original/manifest.json`;
      const records: Shard["records"] = [];
      for (const model of verificationShard(index)) {
        const casePath = `.agents/verification/runs/case-${model}-${index}/manifest.json`;
        const manifest: VerificationManifest = {
          schemaVersion: 1,
          scope: modelPartScope(index),
          sourceRevision,
          sourceInputs,
          tools: {
            ...key.runtime,
            quint: lockedQuintVersion,
            checker: checker.version,
            jarSha256: checker.jarSha256,
          },
          settings: {
            backend: "tlc",
            seeds: [42, 73, 103],
            maxSteps: 25,
            samples: 500,
            replayTraces: 100,
          },
          commands: [
            {
              label: "synthetic-check",
              args: [],
              code: 0,
              elapsedMs: 1,
              log: "synthetic.log",
            },
          ],
          results: [
            {
              name: model,
              controls: [],
              sensitivity:
                model === "space-admission"
                  ? spaceAdmissionPart(
                      verificationJobs[index - 1]!.part,
                    ).orders.map((order) => ({
                      order: spaceAdmissionOrders[order],
                      configurations: 5103,
                    }))
                  : [],
            },
          ],
          complete: true,
        };
        await write(casePath, manifest);
        records.push({ model, path: casePath, elapsedMs: 1 });
      }
      await write(path, {
        kind: "ci-shard",
        index,
        total: verificationJobs.length,
        attempt: 1,
        run: "old-run",
        complete: true,
        records,
      });
      await write(
        `.agents/verification/resources/original-${index}/resources.json`,
        {
          limits,
          code: 0,
          cancelled: false,
          oomKills: 0,
          peakBytes: 1024,
          memoryMaxBytes: limits.memoryMaxBytes,
          manifest: path,
        },
      );
      if (index === 1) {
        const resourcePath = `.agents/verification/resources/original-${index}/resources.json`;
        const resource = await readFile(resolve(root, resourcePath), "utf8");
        await rm(resolve(root, resourcePath));
        await expect(modelCache(root, "save", index)).rejects.toThrow(
          "Missing or duplicate fresh resource proof",
        );
        await write(resourcePath, resource);
        await write(
          ".agents/verification/resources/duplicate/resources.json",
          resource,
        );
        await expect(modelCache(root, "save", index)).rejects.toThrow(
          "Missing or duplicate fresh resource proof",
        );
        await rm(resolve(root, ".agents/verification/resources/duplicate"), {
          recursive: true,
        });
        await write(resourcePath, "malformed");
        await expect(modelCache(root, "save", index)).rejects.toThrow();
        await write(resourcePath, resource);
      }
      await modelCache(root, "save", index);
    }
    await rm(resolve(root, ".agents/verification"), { recursive: true });
    await write("web/unrelated.ts", "after");
    git("add", ".");
    git("commit", "-qm", "unrelated revision");
    expect(cacheOnlyGroupsUnchanged(root, "HEAD^1")).toBe(true);
    expect(cacheOnlyGroupsUnchanged(root, "missing-ref")).toBe(false);
    await write("package.json", '{"changed":true}');
    expect(cacheOnlyGroupsUnchanged(root, "HEAD^1")).toBe(false);
    await write("package.json", "{}");
    const scopedModel = verificationJobs[verificationGroup(3)[0]! - 1]!.model;
    await write(`quint/${scopedModel}.qnt`, "changed model");
    expect(cacheOnlyGroupsUnchanged(root, "HEAD^1")).toBe(false);
    await write(`quint/${scopedModel}.qnt`, "model");
    await rm(resolve(root, "web/unrelated.ts"));
    expect(cacheOnlyGroupsUnchanged(root, "HEAD^1")).toBe(false);
    await write("web/unrelated.ts", "after");
    // Scope publishes only complete cache-only groups. Simulate separate
    // runners/artifact download: no unuploaded scope files may help Delivery.
    const scoped = await scopeModelGroups(root, async (index) =>
      modelCache(root, "restore", index),
    );
    expect(scoped.shards).toEqual([1, 2]);
    await rm(resolve(root, ".agents/verification"), { recursive: true });
    for (const index of [1, 2].flatMap(verificationGroup))
      await modelCache(root, "restore", index);
    await cp(scoped.evidence, resolve(root, ".agents/verification"), {
      recursive: true,
    });
    await aggregateCIShards(
      root,
      new AbortController().signal,
      async (_path, data) => {
        const aggregate = JSON.parse(data);
        expect(aggregate.sourceRevision).toBe(git("rev-parse", "HEAD"));
        expect(
          aggregate.results
            .find(
              (result: { name: string }) => result.name === "space-admission",
            )
            .sensitivity.map((result: { order: number[] }) => result.order),
        ).toEqual(spaceAdmissionOrders);
        expect(
          aggregate.ciShards.map((group: { mode: string }) => group.mode),
        ).toEqual(verificationJobs.map(() => "reused"));
        expect(
          aggregate.ciShards.every(
            (group: { hash: string; originRevision: string }) =>
              /^[0-9a-f]{64}$/.test(group.hash) &&
              group.originRevision === sourceRevision,
          ),
        ).toBe(true);
      },
    );
    // Delivery has Bun/Git only. Aggregation must validate the shard's tools,
    // rather than probing an absent or different Node/Java on its own runner.
    expect(output.mock.calls).toHaveLength(verificationJobs.length + 1);
    for (const [index, args] of output.mock.calls
      .slice(0, verificationJobs.length)
      .entries())
      expect(args[0]).toMatch(
        new RegExp(
          `^Reused model group ${[3, 4, 1, 2].flatMap(verificationGroup)[index]}: [a-f0-9]{64}; origin run old-run$`,
        ),
      );
    expect(output.mock.calls.at(-1)?.[0]).toContain(
      `All ${verificationModels.length} canonical cases accounted for`,
    );
    const bin = resolve(root, "aggregate-bin");
    await mkdir(bin);
    await symlink(Bun.which("git")!, resolve(bin, "git"));
    const child = Bun.spawn(
      [
        process.execPath,
        "--eval",
        `import { aggregateCIShards } from ${JSON.stringify(new URL("./ci-verification.ts", import.meta.url).pathname)};
       await aggregateCIShards(${JSON.stringify(root)}, new AbortController().signal);`,
      ],
      {
        cwd: root,
        env: { ...process.env, PATH: bin },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const [code, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    expect({ code, stderr }).toEqual({ code: 0, stderr: "" });
    expect(stdout).toContain(
      `All ${verificationModels.length} canonical cases accounted for`,
    );
    const receiptPath =
      ".agents/verification/runs/ci-shard-1-reused/origin.json";
    const receipt = JSON.parse(
      await readFile(resolve(root, receiptPath), "utf8"),
    ) as ModelBundle;
    const reusedShard = JSON.parse(
      await readFile(
        resolve(
          root,
          ".agents/verification/runs/ci-shard-1-reused/manifest.json",
        ),
        "utf8",
      ),
    ) as Shard;
    const corruptions: Array<(bundle: ModelBundle) => void> = [
      (bundle) => {
        delete (bundle as Partial<ModelBundle>).toolIdentity;
      },
      (bundle) => {
        bundle.toolIdentity.runtime.node = "foreign-node";
      },
      (bundle) => {
        bundle.toolIdentity.runtime.java = "foreign-java";
      },
      (bundle) => {
        bundle.toolIdentity.runtime.bun = "foreign-bun";
      },
      (bundle) => {
        bundle.toolIdentity.java += "\nforeign full Java identity";
      },
      (bundle) => {
        bundle.toolIdentity.platform = "foreign-platform";
      },
      (bundle) => {
        bundle.toolIdentity.arch = "foreign-arch";
      },
      (bundle) => {
        bundle.cases[0]!.manifest.tools.node = "foreign-node";
      },
    ];
    for (const corrupt of corruptions) {
      const changed = structuredClone(receipt);
      corrupt(changed);
      await write(receiptPath, changed);
      await expect(readReusedBundle(root, reusedShard)).rejects.toThrow();
    }
    await write(receiptPath, receipt);
    const casePath = `.agents/verification/runs/case-${verificationShard(1)[0]}-1/manifest.json`;
    const original = JSON.parse(
      await readFile(resolve(root, casePath), "utf8"),
    );
    await write(casePath, {
      ...original,
      settings: { ...original.settings, samples: 1 },
    });
    await expect(
      aggregateCIShards(root, new AbortController().signal),
    ).rejects.toThrow("artifact differs from origin");
    await write(casePath, original);
    await write(`quint/${verificationShard(1)[0]}.qnt`, "changed model");
    await expect(
      aggregateCIShards(root, new AbortController().signal),
    ).rejects.toThrow("Model cache key changed");
    await rm(resolve(root, ".agents/verification"), { recursive: true });
    await modelCache(root, "restore", 1);
    expect(await readFile(process.env.GITHUB_OUTPUT, "utf8")).toContain(
      "reused=false",
    );
  } finally {
    output.mockRestore();
    for (const [name, value] of [
      ["GITHUB_OUTPUT", previousOutput],
      ["GITHUB_RUN_ID", previousRun],
      ["GITHUB_RUN_ATTEMPT", previousAttempt],
    ] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await rm(root, { recursive: true, force: true });
  }
}, 30000);
