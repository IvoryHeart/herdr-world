/**
 * The shared-file and branch scripts of `pair-box-update.ts` against a real
 * Docker engine and the pair-box image (GNU coreutils, `flock` and the
 * image's git): a read and a replace stay in the shared folder when it is
 * swapped for a link, a special file is refused without waiting, a replace
 * from a stale version is refused, and a branch moves only where the check
 * holds. Opt in with HERDR_WORLD_LIVE_DOCKER=1 and
 * `bun run test --live server/src/share/pair-box-update.live.test.ts`; needs
 * the image built by scripts/containers/build-pair-box.ts. The container is
 * a plain `sleep` of that image with no network, removed afterwards.
 */
import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { spawnCopyProcess } from "./copy-process";
import { pairBoxExec } from "./pair-box-copy";
import {
  IF_CHECKED_OUT_SCRIPT,
  IF_NOT_CHECKED_OUT_SCRIPT,
  pairBoxUpdate,
} from "./pair-box-update";

const liveTest = process.env.HERDR_WORLD_LIVE_DOCKER === "1" ? test : test.skip;
const IMAGE = "localhost/herdr-world-pair-box:dev";

async function docker(...args: string[]) {
  const result = await spawnCopyProcess(["docker", ...args], {
    timeoutMs: 60_000,
  });
  return {
    code: result.code,
    text: new TextDecoder().decode(result.stdout).trim(),
  };
}

liveTest(
  "the shared-file and branch scripts keep to the shared folder and the previewed branch in the real image",
  async () => {
    const name = `herdr-world-share-transfers-${crypto.randomUUID().slice(0, 8)}`;
    const started = await docker(
      "run",
      "-d",
      "--rm",
      "--network=none",
      "--name",
      name,
      "--entrypoint",
      "sleep",
      IMAGE,
      "600",
    );
    expect(started.code).toBe(0);
    const id = started.text;
    const target = { engine: "docker", shareId: "x", containerId: id } as const;
    const update = pairBoxUpdate(spawnCopyProcess, target, () => "n1");
    const { step } = pairBoxExec(spawnCopyProcess, target);
    const sh = (script: string) =>
      step(["sh", "-c", script], "prepare", { allowExit: [0, 1] });
    try {
      await sh(
        "mkdir -p /workspace/shared /workspace/elsewhere /workspace/.herdr-copy-in && printf 'mine\\n' > /workspace/shared/plan.md && printf 'secret\\n' > /workspace/elsewhere/plan.md && mkfifo /workspace/shared/pipe && ln -s /workspace/elsewhere/plan.md /workspace/shared/link.md",
      );
      const read = await update.readFile("/workspace/shared", "plan.md");
      expect(new TextDecoder().decode(read?.bytes)).toBe("mine\n");
      expect(
        await update.readFile("/workspace/shared", "absent.md"),
      ).toBeNull();
      await expect(
        update.readFile("/workspace/shared", "link.md"),
      ).rejects.toThrow("isn't a regular file");
      // A named pipe with no writer: refused at once, nothing waits.
      await expect(
        update.readFile("/workspace/shared", "pipe"),
      ).rejects.toThrow("isn't a regular file");

      const sum = (text: string) =>
        createHash("sha256").update(text).digest("hex");
      await sh("printf 'yours\\n' > /workspace/.herdr-copy-in/a.part");
      const input = {
        staged: "/workspace/.herdr-copy-in/a.part",
        dir: "/workspace/shared",
        name: "plan.md",
        keep: "plan.md.replaced-n1",
      };
      expect(
        await update.replaceFile({ ...input, expected: sum("stale\n") }),
      ).toBe("conflict");
      expect(
        await update.replaceFile({ ...input, expected: sum("mine\n") }),
      ).toBe("replaced");
      const after = await update.readFile("/workspace/shared", "plan.md");
      expect(new TextDecoder().decode(after?.bytes)).toBe("yours\n");
      expect(
        (await sh("ls /workspace/shared | sort | tr '\\n' ' '")).stdout,
      ).toEqual(new TextEncoder().encode("link.md pipe plan.md "));

      // The shared folder swapped for a link to another: nothing is read
      // from or written into the folder it points to.
      await sh(
        "mv /workspace/shared /workspace/shared-away && ln -s /workspace/elsewhere /workspace/shared && printf 'x\\n' > /workspace/.herdr-copy-in/b.part",
      );
      await expect(
        update.readFile("/workspace/shared", "plan.md"),
      ).rejects.toThrow("isn't a plain folder");
      await expect(
        update.replaceFile({
          ...input,
          staged: "/workspace/.herdr-copy-in/b.part",
          expected: sum("secret\n"),
        }),
      ).rejects.toThrow("isn't a plain folder");
      expect(
        new TextDecoder().decode(
          (await sh("cat /workspace/elsewhere/plan.md")).stdout,
        ),
      ).toBe("secret\n");

      // A branch moves only where the folder's HEAD is still the branch at
      // the previewed commit, and only by update-ref where no folder has it.
      await sh(
        "cd /workspace && git init -q -b main repo && cd repo && git -c user.name=Dev -c user.email=dev@example.test commit -q --allow-empty -m one && git branch other",
      );
      const head = new TextDecoder()
        .decode((await sh("git -C /workspace/repo rev-parse HEAD")).stdout)
        .trim();
      const run = (script: string, ...args: string[]) =>
        step(["sh", "-c", script, "sh", ...args, "true"], "check", {
          allowExit: [0, 90],
        });
      expect(
        (
          await run(
            IF_CHECKED_OUT_SCRIPT,
            "/workspace/repo",
            "refs/heads/main",
            head,
          )
        ).code,
      ).toBe(0);
      await sh("git -C /workspace/repo checkout -q other");
      expect(
        (
          await run(
            IF_CHECKED_OUT_SCRIPT,
            "/workspace/repo",
            "refs/heads/main",
            head,
          )
        ).code,
      ).toBe(90);
      expect(
        (
          await run(
            IF_NOT_CHECKED_OUT_SCRIPT,
            "/workspace/repo",
            "refs/heads/main",
          )
        ).code,
      ).toBe(0);
      expect(
        (
          await run(
            IF_NOT_CHECKED_OUT_SCRIPT,
            "/workspace/repo",
            "refs/heads/other",
          )
        ).code,
      ).toBe(90);
    } finally {
      await docker("rm", "-f", id);
    }
  },
  120_000,
);
