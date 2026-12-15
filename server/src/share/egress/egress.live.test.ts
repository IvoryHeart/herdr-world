/**
 * A shared container's internet access against a real Docker engine and the
 * pair-box image (openspec share-world, D11): the container keeps
 * `--network=none`; World's relay runs in it through `docker exec` with the
 * image's own node, and a program's proxied request reaches only what World
 * connects (here an in-memory far end, so no real internet is used). A
 * private address is answered 403, and without the proxy nothing leaves.
 * Opt in with HERDR_WORLD_LIVE_DOCKER=1 and `bun run test --live <this file>`;
 * needs the image built by scripts/containers/build-pair-box.ts (the relay
 * needs nothing in it but its node and curl).
 */
import { expect, test } from "bun:test";
import { mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createContainers } from "../../features/containers/service";
import { systemScheduler } from "../../service/clock";
import { runProcessWithCodeTimeout } from "../../utils/process-utils";
import { startLoginProcess } from "../login/process";
import { startEgress } from "./egress";
import { egressRelayArgv } from "./supervisor";
import { fakeInternet } from "./testing/fakes";

/** Builds a private address in parts, so no private literal is committed. */
const ip = (...octets: number[]) => octets.join(".");

const liveTest = process.env.HERDR_WORLD_LIVE_DOCKER === "1" ? test : test.skip;

liveTest(
  "a container with internet access reaches only what World connects for it",
  async () => {
    const scratch = await realpath(
      await mkdtemp(join(tmpdir(), "share-network-live-")),
    );
    const shareId = `share-network-${scratch
      .slice(-6)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "x")}`;
    const name = `herdr-world-share-${shareId}`;
    const containers = createContainers({
      homeDir: join(scratch, "home"),
      // Another build of the recipe, as the other live tests take it.
      ...(process.env.HERDR_WORLD_LIVE_IMAGE
        ? { image: process.env.HERDR_WORLD_LIVE_IMAGE }
        : {}),
    });
    const run = (argv: string[]) => runProcessWithCodeTimeout(argv, 60_000);
    const internet = fakeInternet();
    let session: ReturnType<typeof startEgress> | null = null;
    try {
      const keygen = await run([
        "ssh-keygen",
        "-q",
        "-t",
        "ed25519",
        "-N",
        "",
        "-f",
        join(scratch, "key"),
      ]);
      expect(keygen.code).toBe(0);
      const login = (await readFile(join(scratch, "key.pub"), "utf8")).trim();
      const started = (await containers.handle("world.containers.start", {
        share_id: shareId,
        engine: "docker",
        access: "shared-account",
        logins: [login],
        network: "internet",
      })) as { container: { id: string; network: string } };
      expect(started.container.network).toBe("internet");
      const inspected = await run([
        "docker",
        "container",
        "inspect",
        "--format",
        "{{.HostConfig.NetworkMode}}",
        name,
      ]);
      expect(inspected.stdout.trim()).toBe("none");

      session = startEgress({
        relay: startLoginProcess(
          egressRelayArgv({
            engine: "docker",
            shareId,
            id: started.container.id,
          }),
        ),
        resolve: async (host) => {
          if (host === "example.test") return ["1.1.1.1"];
          throw new Error("not found");
        },
        ownAddresses: () => [],
        connect: internet.connect,
        allowed: () => true,
        scheduler: systemScheduler,
        log: () => {},
      });
      expect(await session.ready).toBe(3128);

      const made = internet.nextSocket();
      const fetched = run([
        "docker",
        "exec",
        "-u",
        "box",
        name,
        "curl",
        "-sS",
        "--max-time",
        "20",
        "http://example.test/hello",
      ]);
      const far = await made;
      expect(
        await far.receivedUntil((text) => text.includes("\r\n\r\n")),
      ).toStartWith("GET /hello HTTP/1.1\r\n");
      far.events.data(
        Buffer.from(
          "HTTP/1.1 200 OK\r\nContent-Length: 5\r\nConnection: close\r\n\r\nhello",
        ),
      );
      far.events.end();
      far.events.close();
      expect((await fetched).stdout).toBe("hello");

      const refused = await run([
        "docker",
        "exec",
        "-u",
        "box",
        name,
        "curl",
        "-s",
        "-o",
        "/dev/null",
        "-w",
        "%{http_code}",
        "--max-time",
        "20",
        `http://${ip(10, 0, 0, 1)}/`,
      ]);
      expect(refused.stdout).toBe("403");
      const direct = await run([
        "docker",
        "exec",
        "-u",
        "box",
        name,
        "curl",
        "-sS",
        "--noproxy",
        "*",
        "--max-time",
        "5",
        "http://1.1.1.1/",
      ]);
      expect(direct.code).not.toBe(0);
      expect(internet.tried).toEqual(["1.1.1.1:80"]);
    } finally {
      session?.stop();
      await session?.gone;
      await containers
        .handle("world.containers.destroy", {
          engine: "docker",
          name,
          confirmed: true,
        })
        .catch(() => {});
      await run(["docker", "volume", "rm", name]);
      await rm(scratch, { recursive: true, force: true });
    }
  },
  180_000,
);
