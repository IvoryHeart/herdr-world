import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RELEASE_PLATFORMS } from "./release-platforms";

test("staged public npm packages run the global lifecycle through the native dependency", async () => {
  const directory = mkdtempSync(join(tmpdir(), "world-npm-stage-"));
  const version = "9.8.7";
  try {
    for (const platform of RELEASE_PLATFORMS) {
      const packageName = `herdr-world-${platform.id}`;
      const source = join(directory, packageName);
      mkdirSync(join(source, "LICENSES"), { recursive: true });
      for (const name of [
        platform.binary,
        "LICENSE",
        "THIRD_PARTY_NOTICES.md",
        "DEPENDENCY_NOTICES.md",
        "DEPENDENCY_LICENSES.md",
        "UPSTREAM.md",
        "LICENSES/synthetic.txt",
      ]) {
        writeFileSync(join(source, name), "synthetic fixture\n");
      }
      if (platform.os !== "win32")
        writeFileSync(
          join(source, platform.binary),
          '#!/bin/sh\nprintf "%s\\n" "$*" >> "$WORLD_NPM_TEST_LOG"\n',
          { mode: 0o755 },
        );
      writeFileSync(
        join(source, "VERSION"),
        `herdr-world ${version} ${platform.id}\n`,
      );
      const archiveName = `herdr-world-v${version}-${platform.id}.tar.xz`;
      const archive = join(directory, archiveName);
      const packed = Bun.spawnSync([
        "tar",
        "-cJf",
        archive,
        "-C",
        directory,
        packageName,
      ]);
      expect(packed.exitCode).toBe(0);
      const digest = createHash("sha256")
        .update(readFileSync(archive))
        .digest("hex");
      writeFileSync(`${archive}.sha256`, `${digest}  ${archiveName}\n`);
    }
    const staged = Bun.spawnSync([
      process.execPath,
      join(import.meta.dir, "stage-npm-release.ts"),
      version,
      directory,
    ]);
    expect(staged.stderr.toString()).toBe("");
    expect(staged.exitCode).toBe(0);
    for (const name of [
      "launcher",
      ...RELEASE_PLATFORMS.map((platform) => platform.id),
    ]) {
      const manifest = JSON.parse(
        readFileSync(join(directory, "npm", name, "package.json"), "utf8"),
      );
      expect(manifest.homepage).toBe("https://herdr.world/");
      if (name === "launcher") {
        expect(manifest.scripts.postinstall).toBe("node bin/postinstall.mjs");
        expect(
          readFileSync(
            join(directory, "npm", name, "bin/postinstall.mjs"),
            "utf8",
          ),
        ).toContain("finishNpmInstall");
      } else expect(manifest.scripts).toBeUndefined();
    }
    // Run npm's real global lifecycle with a synthetic payload, never a service.
    if (process.platform !== "win32") {
      const platform = `${process.platform}-${process.arch}`;
      const packs = join(directory, "packs");
      const prefix = join(directory, "global");
      mkdirSync(packs);
      for (const name of [platform, "launcher"]) {
        const packed = Bun.spawnSync([
          "npm",
          "pack",
          join(directory, "npm", name),
          "--pack-destination",
          packs,
          "--silent",
        ]);
        expect(packed.exitCode).toBe(0);
      }
      const log = join(directory, "service-calls");
      const name = `@ivoryheart/herdr-world-${platform}`;
      const payload = join(
        packs,
        `ivoryheart-herdr-world-${platform}-${version}.tgz`,
      );
      const server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch(request): Response {
          const path = decodeURIComponent(new URL(request.url).pathname);
          if (path === "/payload.tgz") return new Response(Bun.file(payload));
          if (path === "/" + name)
            return Response.json({
              name,
              "dist-tags": { latest: version },
              versions: {
                [version]: {
                  name,
                  version,
                  dist: {
                    tarball: `${server.url}payload.tgz`,
                    shasum: createHash("sha1")
                      .update(readFileSync(payload))
                      .digest("hex"),
                  },
                },
              },
            });
          return new Response("not found", { status: 404 });
        },
      });
      try {
        const installed = Bun.spawn(
          [
            "npm",
            "install",
            "--global",
            "--prefix",
            prefix,
            "--registry",
            String(server.url),
            "--foreground-scripts",
            "--no-audit",
            "--no-fund",
            join(packs, `ivoryheart-herdr-world-${version}.tgz`),
          ],
          {
            env: {
              ...process.env,
              HERDR_WORLD_NO_SERVICE: undefined,
              WORLD_NPM_TEST_LOG: log,
            },
            stdout: "pipe",
            stderr: "pipe",
          },
        );
        const [code, stderr] = await Promise.all([
          installed.exited,
          new Response(installed.stderr).text(),
          new Response(installed.stdout).text(),
        ]);
        expect(code, stderr).toBe(0);
        expect(stderr).not.toContain("automatic service setup failed");
        expect(readFileSync(log, "utf8")).toBe("service install --automatic\n");
        expect(
          existsSync(
            join(
              prefix,
              "lib/node_modules/@ivoryheart/herdr-world/node_modules/@ivoryheart",
              `herdr-world-${platform}/bin/herdr-world`,
            ),
          ),
        ).toBe(true);
      } finally {
        await server.stop(true);
      }
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
