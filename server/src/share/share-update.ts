/**
 * Push and pull updates by hand (openspec share-world, D3, D4 and decision
 * 2, task 2.4a): after the first copy, either side moves a newer version of
 * one shared item, always shown first. A preview changes nothing and
 * returns what would change with the values it read (`expected`); an apply
 * takes those values back and refuses when anything moved since, like a
 * World command's shown-value check.
 *
 * Each call runs in its own World temporary folder, always removed; a staged
 * file in the container is removed whether or not the update worked. A
 * refusal or failure is a plain sentence, never a secret or a tool's raw
 * output.
 */
import { type CopyInPorts, withTempFolder } from "./copy-in";
import { failureOf } from "./copy-step";
import { applyFilePull, planFilePull } from "./file-pull";
import { applyFilePush, filePushVerdict, planFilePush } from "./file-push";
import { type CopyTarget, pairBoxCopy } from "./pair-box-copy";
import { pairBoxUpdate } from "./pair-box-update";
import {
  applyRepositoryPull,
  planRepositoryPull,
  repositoryPullVerdict,
} from "./repository-pull";
import {
  applyRepositoryPush,
  planRepositoryPush,
  repositoryPushVerdict,
} from "./repository-push";
import type {
  PullItem,
  PullPreview,
  PullRequest,
  PushItem,
  PushPreview,
  PushRequest,
  UpdateResult,
} from "./share-update-items";

/** The container-side tools for one call. */
function toolsFor(target: CopyTarget, ports: CopyInPorts) {
  return {
    update: pairBoxUpdate(ports.process, target, ports.newId),
    copier: pairBoxCopy(ports.process, target, ports.newId),
  };
}

/**
 * A push preview: a refused one carries only its item, status and reason
 * (review R3-4), never what it would change, so nothing the scan refused,
 * not even a line or a path, reaches the reply or a view.
 */
function withChange(
  item: PushItem,
  verdict: { status: PushPreview["status"]; reason?: string },
  change: PushPreview["change"],
  expected: PushPreview["expected"],
): PushPreview {
  if (verdict.status === "refused") return { item, ...verdict };
  return { item, ...verdict, change, expected };
}

/** What would change if `item` were pushed into the target container. */
export function previewPush(
  item: PushItem,
  target: CopyTarget,
  ports: CopyInPorts,
): Promise<PushPreview> {
  const { update } = toolsFor(target, ports);
  return withTempFolder(ports.tempRoot, "herdr-world-push-", async (dir) => {
    try {
      if (item.kind === "repository") {
        const plan = await planRepositoryPush(item, ports, update);
        return withChange(
          item,
          repositoryPushVerdict(plan),
          plan.change,
          plan.expected,
        );
      }
      const plan = await planFilePush(item, ports, update, dir);
      return withChange(
        item,
        filePushVerdict(plan),
        plan.change,
        plan.expected,
      );
    } catch (error) {
      return { item, ...failureOf(error, "World couldn't look at this item.") };
    }
  });
}

/** Push a previewed item into the target container. */
export function applyPush(
  request: PushRequest,
  target: CopyTarget,
  ports: CopyInPorts,
): Promise<UpdateResult<PushItem>> {
  const tools = toolsFor(target, ports);
  return withTempFolder(ports.tempRoot, "herdr-world-push-", async (dir) => {
    const { item } = request;
    try {
      if (request.kind === "repository") {
        const { plan, pushed } = await applyRepositoryPush(
          request.item,
          request.expected,
          ports,
          { ...tools, dir },
        );
        return {
          item,
          status: pushed ? "done" : "unchanged",
          change: plan.change,
          destination: plan.dest,
        };
      }
      const { plan, pushed, note } = await applyFilePush(
        request.item,
        request.expected,
        ports,
        { ...tools, dir },
      );
      return {
        item,
        status: pushed ? "done" : "unchanged",
        ...(note ? { note } : {}),
        change: plan.change,
        destination: plan.dest,
      };
    } catch (error) {
      return { item, ...failureOf(error, "World couldn't push this item.") };
    }
  });
}

/** What would change if `item` were pulled from the target container. */
export function previewPull(
  item: PullItem,
  target: CopyTarget,
  ports: CopyInPorts,
): Promise<PullPreview> {
  const { update } = toolsFor(target, ports);
  const withShare = { ...ports, shareId: target.shareId };
  return withTempFolder(ports.tempRoot, "herdr-world-pull-", async (dir) => {
    try {
      if (item.kind === "repository") {
        const plan = await planRepositoryPull(item, withShare, update, {
          dir,
        });
        return {
          item,
          ...repositoryPullVerdict(plan),
          note: plan.note,
          change: plan.change,
          expected: plan.expected,
        };
      }
      const plan = await planFilePull(item, ports, update);
      return {
        item,
        status: "ready",
        change: plan.change,
        expected: plan.expected,
      };
    } catch (error) {
      return { item, ...failureOf(error, "World couldn't look at this item.") };
    }
  });
}

/** Pull a previewed item from the target container into this computer. */
export function applyPull(
  request: PullRequest,
  target: CopyTarget,
  ports: CopyInPorts,
): Promise<UpdateResult<PullItem>> {
  const { update } = toolsFor(target, ports);
  const withShare = { ...ports, shareId: target.shareId };
  return withTempFolder(ports.tempRoot, "herdr-world-pull-", async (dir) => {
    const { item } = request;
    try {
      if (request.kind === "repository") {
        const { plan, pulled } = await applyRepositoryPull(
          request.item,
          request.expected,
          withShare,
          { update, dir },
        );
        return {
          item,
          status: pulled ? "done" : "unchanged",
          note: plan.note,
          change: plan.change,
          destination: plan.branchName,
        };
      }
      const { plan } = await applyFilePull(
        request.item,
        request.expected,
        ports,
        update,
      );
      return {
        item,
        status: "done",
        change: plan.change,
        destination: plan.dest,
      };
    } catch (error) {
      return { item, ...failureOf(error, "World couldn't pull this item.") };
    }
  });
}
