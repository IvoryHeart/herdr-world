/**
 * An invited person's login to a real pair-box container, through both
 * Worlds, with this computer's own `ssh` and each World's own key in its own
 * agent (openspec share-world, task 3.1, D11 and D14): a key added to the
 * running container opens it, and a revoke ends the login inside it even
 * before the container stops. No agent or key of the person's is used:
 * `SSH_AUTH_SOCK` points nowhere and `HOME` is a scratch folder. Opt in with HERDR_WORLD_LIVE_DOCKER=1 and
 * `bun run test --live server/src/share/login/pair-box.live.test.ts`; see
 * `../copy-in.live.test.ts` for the image and DOCKER_HOST.
 */
import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { runBounded } from "../../containers/bounded-run";
import { PAIR_BOX, shareLoginArgv } from "../../containers/share-container";
import {
  addShareLogin,
  readShareHostKey,
  removeShareLogin,
  setWorldLogin,
  WORLD_LOGIN_WORD,
} from "../../containers/share-keys";
import { createContainers } from "../../features/containers/service";
import { containerSshOptions } from "../../herdr-core/container-transport";
import { KNOWN_HOSTS_FILE, knownHostLine } from "../../herdr-core/share-route";
import { createWorldKeys, worldLoginOptions } from "../keys/world-keys";
import { acceptedPair, stopPairs } from "./testing/pair";

const liveTest = process.env.HERDR_WORLD_LIVE_DOCKER === "1" ? test : test.skip;

liveTest(
  "an added key opens the real container through both Worlds; a revoke ends that login inside it",
  async () => {
    const root = await mkdtemp(join(tmpdir(), "hw-box-"));
    const shareId = `share-keys-${crypto.randomUUID().slice(0, 8)}`;
    const name = `herdr-world-share-${shareId}`;
    const at = { engine: "docker", shareId } as const;
    const containers = createContainers({
      homeDir: join(root, "home"),
      ...(process.env.HERDR_WORLD_LIVE_IMAGE
        ? { image: process.env.HERDR_WORLD_LIVE_IMAGE }
        : {}),
    });
    // Each World's own key, held in its own process.
    const sharerKeys = createWorldKeys();
    const invitedKeys = createWorldKeys();
    const invited = await invitedKeys.publicKey();
    // The person's agent is never reached: this one points nowhere.
    // The engine stays reachable for the sharer's own route.
    const engine = dirname(Bun.which("docker") ?? "/usr/bin/docker");
    const env = {
      PATH: `/usr/bin:/bin:${engine}`,
      HOME: root,
      SSH_AUTH_SOCK: join(root, "no-agent"),
      ...(process.env.DOCKER_HOST
        ? { DOCKER_HOST: process.env.DOCKER_HOST }
        : {}),
    };
    /** One command in the container, as the invited person's World runs it. */
    const ssh = (options: readonly string[], command: string) =>
      Bun.spawn(["ssh", ...options, "box@container.invalid", command], {
        env,
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
      });
    /** How many processes in the container carry this word, from outside it. */
    const running = async (word: string) =>
      (await Bun.$`docker top ${name} -eo pid,args`.text())
        .split("\n")
        .filter((line) => line.includes(word)).length;
    try {
      // No extra key: World's own goes in by itself.
      await containers.handle("world.containers.start", {
        share_id: shareId,
        engine: "docker",
        access: "shared-account",
        logins: [],
      });
      const host = await readShareHostKey(
        (argv, timeoutMs) => runBounded(argv, { timeoutMs }),
        at,
      );
      if (host.kind !== "ok") throw new Error("no host key");
      const uid = `s-${"b".repeat(26)}`;
      const pair = await acceptedPair({
        login: shareLoginArgv("docker", shareId),
        hostKey: host.stdout.trim(),
        loginKey: invited,
        keys: invitedKeys,
      });
      const { command } = await pair.b.sharing.routes.open(pair.uid);
      const once = async (text: string) => {
        const child = ssh(command, text);
        const stdout = await new Response(child.stdout).text();
        return { stdout, code: await child.exited };
      };

      // No login server runs while nobody is logged in.
      expect(await running("sshd")).toBe(0);

      // The container doesn't know the key until the sharer's World adds it.
      expect((await once("id -un")).code).toBe(255);
      expect(await addShareLogin(runBounded, at, uid, invited)).toBe(true);
      expect(await once("id -un; exit 3")).toEqual({
        stdout: "box\n",
        code: 3,
      });

      // A login left open ends with the share, not with the container.
      const open = ssh(command, "echo ready; exec sleep 98765");
      await open.stdout.getReader().read();
      expect(await running("98765")).toBeGreaterThan(0);
      const share = pair.shareOf(pair.a);
      await pair.a.sharing.commands.submit({
        id: "c-revoke",
        field: "revoke",
        uid: pair.uid,
        revision: share.revision,
        container: "archive",
        confirmed: false,
      });
      expect(await open.exited).toBe(255);
      await Promise.all(pair.started.map(({ gone }) => gone));
      // Its sshd, root's and the account's, is gone.
      expect(await running("sshd")).toBe(0);
      // As with any ssh, a program it started stays: design D14 says so, and
      // a revoke therefore stops the container as well.
      expect(await running("98765")).toBe(1);

      // Taken out again, the key opens nothing even through the engine.
      expect(await removeShareLogin(runBounded, at, uid)).toBe(true);
      const keys =
        await Bun.$`docker exec ${name} cat ${PAIR_BOX.loginKeys}`.text();
      expect(keys).not.toContain(invited);

      // The sharer's World logs in to its own container with its own key,
      // which goes in by itself and replaces the key of an earlier start.
      const own = join(root, "own");
      await mkdir(own, { mode: 0o700 });
      const kh = join(own, KNOWN_HOSTS_FILE);
      await Bun.write(kh, knownHostLine(shareId, host.stdout.trim()));
      const options = containerSshOptions(
        {
          id: "share-docker-live",
          label: "live",
          type: "container",
          runtime: "herdr-core",
          container_engine: "docker",
          share_id: shareId,
          auto_connect: false,
        },
        kh,
        await worldLoginOptions(sharerKeys, own),
      );
      const sharer = async () => {
        const child = ssh(options, "id -un");
        const stdout = await new Response(child.stdout).text();
        return { stdout, code: await child.exited };
      };
      expect((await sharer()).code).toBe(255);
      expect(
        await setWorldLogin(
          runBounded,
          at,
          await createWorldKeys().publicKey(),
        ),
      ).toBe(true);
      expect(
        await setWorldLogin(runBounded, at, await sharerKeys.publicKey()),
      ).toBe(true);
      expect(await sharer()).toEqual({ stdout: "box\n", code: 0 });
      const lines =
        await Bun.$`docker exec ${name} cat ${PAIR_BOX.loginKeys}`.text();
      expect(
        lines.split("\n").filter((line) => line.endsWith(WORLD_LOGIN_WORD)),
      ).toEqual([`${await sharerKeys.publicKey()} ${WORLD_LOGIN_WORD}`]);

      await containers.handle("world.containers.stop", {
        engine: "docker",
        name,
      });
      expect((await Bun.$`docker ps -q -f name=${name}`.text()).trim()).toBe(
        "",
      );
    } finally {
      await stopPairs();
      await Promise.all([sharerKeys.stop(), invitedKeys.stop()]);
      await Bun.$`docker rm -f ${name}`.quiet().nothrow();
      await Bun.$`docker volume rm ${name} ${name}.key`.quiet().nothrow();
      await rm(root, { recursive: true, force: true });
    }
  },
  60_000,
);
