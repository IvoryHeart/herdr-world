import { hostFailure, parseHostLines } from "./host";
import type { IdeHostResult } from "./hosts";
import type {
  IdeInstanceView,
  IdeRevealRefusal,
  IdeRevealResult,
} from "./instance-types";

/**
 * A page's workbench window may still be starting when it asks to open a
 * file (Open in Code on a project it hadn't loaded): look this often and
 * this many times for its extension host.
 */
const REVEAL_LOOK_MS = 1_000;
const REVEAL_LOOKS = 30;

type RevealInstance = Pick<
  IdeInstanceView,
  "generation" | "hostLabel" | "sshDestination" | "state" | "stopping"
>;

const refuse = (
  code: IdeRevealRefusal["code"],
  message: string,
): IdeRevealResult => ({ ok: false, refusal: { code, message } });

const notOpen = () =>
  refuse(
    "not-open",
    "That workbench isn't open in World any more. Open the project in Code again.",
  );

/**
 * Opens a file in the workbench window one Code page shows (instances.ts
 * `reveal`, host.ts hostRevealScript): only while World is attached to the
 * same instance under the same generation, looking again while the window
 * is still starting. `current` reads the instance afresh each time, so a
 * Stop or a reconnect during a look ends it.
 */
export async function revealInWorkbench<I extends RevealInstance>(
  current: () => I | undefined,
  generation: number,
  run: (instance: I) => Promise<IdeHostResult>,
  sleep: (ms: number) => Promise<void>,
): Promise<IdeRevealResult> {
  for (let look = 0; ; look++) {
    const instance = current();
    if (!instance || instance.stopping || instance.state !== "ready")
      return notOpen();
    if (instance.generation !== generation)
      return refuse(
        "stale",
        "The connection reconnected since this page loaded. Choose the project again.",
      );
    const result = await run(instance);
    if (current() !== instance || instance.stopping) return notOpen();
    const { values, log } = parseHostLines(result.stdout);
    const outcome = result.code === 0 ? values.get("reveal") : undefined;
    const host = instance.hostLabel;
    if (outcome === "ok") return { ok: true };
    if (outcome === "none" && look + 1 < REVEAL_LOOKS) {
      await sleep(REVEAL_LOOK_MS);
      continue;
    }
    switch (outcome) {
      case "none":
        return refuse(
          "loading",
          `World couldn't find this page's VS Code window on ${host}. Once it shows the project, try again.`,
        );
      case "many":
        return refuse(
          "many",
          `This page shows more than one VS Code window on ${host} (one is still closing after a reload), so World won't guess which to use. Try again in a minute, or reload Code.`,
        );
      case "unsupported":
      case "nosocket":
        return refuse(
          "unsupported",
          `This IDE server on ${host} can't open files from World. Open the file from its Explorer instead.`,
        );
      case "gone":
      case "foreign":
        return notOpen();
      case "failed":
        return refuse(
          "failed",
          `VS Code didn't open the file${log.length ? `: ${log.at(-1)!.trim().slice(0, 240)}` : "."}`,
        );
      default:
        return refuse(
          "failed",
          hostFailure(result.code, host, Boolean(instance.sshDestination)),
        );
    }
  }
}
