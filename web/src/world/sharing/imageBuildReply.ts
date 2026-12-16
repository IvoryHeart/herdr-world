/**
 * What the service says about the shared container's image: whether each
 * engine has it, what building it downloads, and how a build ended
 * (server/src/features/containers/build-image.ts).
 */
import type { ContainerEngineId } from "../../../../shared/containerEngine";
import { fields, list, ReplyError, text } from "./replyReading";

export type ImageState = {
  /** Each answering engine; `built` is null when World couldn't tell. */
  engines: { engine: ContainerEngineId; built: boolean | null }[];
  /** The engine a build is running on now, in any browser. */
  building: ContainerEngineId | null;
  /** What a build downloads, in the service's words. */
  note: string;
};

export type ImageBuildOutcome = {
  status: "built" | "failed" | "cancelled";
  reason?: string;
  /** The last lines a failed build printed. */
  output: string[];
  historyRecorded: boolean;
};

/** The reply of `world.containers.build_image`. */
export function parseImageBuild(reply: unknown): ImageBuildOutcome {
  const body = fields(reply);
  const { status } = body;
  if (status !== "built" && status !== "failed" && status !== "cancelled")
    throw new ReplyError();
  if (typeof body.history_recorded !== "boolean") throw new ReplyError();
  return {
    status,
    ...(body.reason === undefined ? {} : { reason: text(body.reason) }),
    output: list(body.output, text),
    historyRecorded: body.history_recorded,
  };
}
