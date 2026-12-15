import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Model } from "./traces";
import { removeRuntimeStartGuard } from "./runtime-start-control";

export type ImplementationFault =
  | "binding-duplicate"
  | "binding-listing-move"
  | "binding-absence"
  | "binding-partial"
  | "binding-authority"
  | "primary"
  | "background-guard"
  | "catalogue"
  | "retired-owner"
  | "selected-hint"
  | "credit-index"
  | "qualified-generation"
  | "chunk-index"
  | "admission-fence"
  | "incarnation-reset"
  | "effect-authorization"
  | "effect-generation"
  | "effect-not-sent"
  | "core-gap"
  | "core-heartbeat"
  | "core-stale"
  | "core-missed-cut"
  | "core-view-retired"
  | "core-kill-pid-only"
  | "core-kill-plan-once"
  | "core-watch-interactive"
  | "core-watch-unconfirmed"
  | "core-watch-order"
  | "core-typing-replay"
  | "core-seat-resize"
  | "core-seat-gap"
  | "seen-forget-look"
  | "seen-hidden-look"
  | "seen-stale-look"
  | "seen-blind-write"
  | "core-missing-foreground"
  | "move-assume-alive"
  | "move-start-first-codex"
  | "move-no-fork-guard"
  | "move-native-handoff"
  | "move-no-settle"
  | "write-cas"
  | "write-settle-publish"
  | "identity-end"
  | "identity-conflict"
  | "share-one-run"
  | "share-false-accept"
  | "share-agent-agreement"
  | "share-input-refused"
  | "ide-queue"
  | "ide-start-epoch";
export async function mutateImplementation(
  name: Model,
  fault: ImplementationFault,
  { root, output }: { root: string; output: string },
) {
  const allowed: Partial<Record<Model, readonly ImplementationFault[]>> = {
    "herdr-core-runtime": [
      "core-gap",
      "core-heartbeat",
      "core-stale",
      "core-missed-cut",
      "core-view-retired",
      "core-kill-pid-only",
      "core-kill-plan-once",
      "core-watch-interactive",
      "core-watch-unconfirmed",
      "core-watch-order",
      "core-typing-replay",
      "core-seat-resize",
      "core-seat-gap",
      "core-missing-foreground",
    ],
    "agent-move": [
      "primary",
      "move-assume-alive",
      "move-start-first-codex",
      "move-no-fork-guard",
      "move-native-handoff",
      "move-no-settle",
    ],
    "herdr-core-seen": [
      "seen-forget-look",
      "seen-hidden-look",
      "seen-stale-look",
      "seen-blind-write",
    ],
    "ide-lifecycle": ["ide-queue", "ide-start-epoch"],
    "world-write-path": ["primary", "write-cas", "write-settle-publish"],
    "agent-identity": ["primary", "identity-end", "identity-conflict"],
    "share-task-ownership": ["primary", "share-one-run", "share-false-accept"],
    "share-driver-lock": [
      "primary",
      "share-agent-agreement",
      "share-input-refused",
    ],
    "effect-recovery": [
      "primary",
      "effect-authorization",
      "effect-generation",
      "effect-not-sent",
    ],
    "binding-resolution": [
      "primary",
      "binding-duplicate",
      "binding-listing-move",
      "binding-absence",
      "binding-partial",
      "binding-authority",
    ],
    "observation-base": ["primary", "incarnation-reset"],
    "runtime-drain": ["primary", "background-guard"],
    "creation-flow": ["primary", "admission-fence"],
    "browser-refresh": ["primary", "catalogue"],
    "browser-preparation": [
      "primary",
      "retired-owner",
      "selected-hint",
      "qualified-generation",
    ],
    "chunk-credits": ["primary", "credit-index"],
    "chunk-assembly": ["primary", "chunk-index"],
  };
  assert(
    (allowed[name] ?? ["primary"]).includes(fault),
    "Unsupported model/fault combination",
  );
  const owners: Record<Model, string> = {
    "connection-registry": "server/src/connections/profile-service.ts",
    "claude-tap-lock": "server/src/usage/claude-tap.ts",
    "herdr-core-runtime": "server/src/herdr-core/mirror.ts",
    "herdr-core-seen": "web/src/world/coreShared.ts",
    "agent-move": "server/src/world/agent-move.ts",
    "world-write-path": "server/src/world/snapshot.ts",
    "agent-identity": "server/src/world/agent-resolver.ts",
    "share-task-ownership": "shared/shareTaskRules.ts",
    "share-driver-lock": "shared/shareDriverRules.ts",
    "ide-lifecycle": "server/src/ide/instances.ts",
    "binding-resolution": "server/src/world/binding-resolution.ts",
    "observation-base": "server/src/world/observation-v1.ts",
    "runtime-leases": "server/src/connections/manager.ts",
    "runtime-control": "server/src/connections/manager.ts",
    "runtime-drain": "server/src/connections/manager.ts",
    "browser-refresh": "web/src/world/runtimeStore.ts",
    "browser-preparation": "web/src/world/runtimeStore.ts",
    "space-admission": "web/src/world/spaceAdmission.ts",
    "chunk-credits": "server/src/terminal/world-snapshot-admission.ts",
    "chunk-assembly": "web/src/api.ts",
    "creation-flow": "web/src/creationRequests.ts",
    "ranger-authority": "server/src/assistant/actions.ts",
    "ranger-recovery": "server/src/assistant/task-storage.ts",
    "effect-recovery": "server/src/effects/runner.ts",
  };
  const owner =
    name === "effect-recovery" && fault === "effect-not-sent"
      ? "server/src/storage/effect-transitions.ts"
      : name === "herdr-core-runtime" && fault === "core-view-retired"
        ? "server/src/herdr-core/topology.ts"
        : name === "herdr-core-runtime" && fault === "core-missing-foreground"
          ? "server/src/herdr-core/recipient.ts"
          : name === "herdr-core-runtime" && fault.startsWith("core-kill-")
            ? "server/src/herdr-core/kill-plan.ts"
            : name === "herdr-core-runtime" &&
                (fault === "core-watch-interactive" ||
                  fault === "core-watch-unconfirmed")
              ? "server/src/herdr-core/watch-params.ts"
              : name === "herdr-core-runtime" && fault === "core-watch-order"
                ? "web/src/coreWatch.ts"
                : name === "herdr-core-runtime" &&
                    (fault.startsWith("core-typing-") ||
                      fault.startsWith("core-seat-"))
                  ? "server/src/herdr-core/typing.ts"
                  : name === "herdr-core-seen" && fault === "seen-blind-write"
                    ? "server/src/herdr-core/shared-state.ts"
                    : name === "observation-base" &&
                        fault === "incarnation-reset"
                      ? "web/src/world/observationBase.ts"
                      : name === "creation-flow" && fault === "admission-fence"
                        ? "web/src/world/createdTerminalAdmission.ts"
                        : name === "world-write-path" && fault === "write-cas"
                          ? "server/src/world/commands.ts"
                          : name === "agent-identity" && fault === "primary"
                            ? "server/src/world/agent-records.ts"
                            : fault === "share-input-refused"
                              ? "server/src/share/drivers/gate.ts"
                              : owners[name];
  const original = await readFile(resolve(root, owner), "utf8");
  let contents: string;
  if (name === "claude-tap-lock") {
    const guard =
      "(ports.kill ?? process.kill)(owner, 0);\n        return false;";
    assert.equal(original.split(guard).length, 2, "tap liveness guard changed");
    contents = original.replace(
      guard,
      "(ports.kill ?? process.kill)(owner, 0);\n        return true;",
    );
  } else if (name === "connection-registry") {
    const guard = "this.mutationQueue.then(async () => {";
    assert.equal(
      original.split(guard).length,
      2,
      "registry queue mutation target changed",
    );
    contents = original.replace(guard, "Promise.resolve().then(async () => {");
  } else if (name === "herdr-core-runtime") {
    const guards: Record<string, [string, string]> = {
      "core-gap": ["if (seq !== this.cursorValue + 1) {", "if (false) {"],
      "core-heartbeat": [
        'if (seq === this.cursorValue) return "alive";',
        'return "alive";',
      ],
      "core-stale": [
        'if (seq <= this.cursorValue) return "stale";',
        'if (false) return "stale";',
      ],
      "core-missed-cut": [
        'if (line.method === "missed") {\n      if (seq < this.cursorValue) {',
        "if (false) {\n      if (seq < this.cursorValue) {",
      ],
      // The read model shows a retired mirror as current.
      "core-view-retired": ["if (!source.actionable)", "if (false)"],
      // A kept replacement that reuses the pid passes as the confirmed program.
      "core-kill-pid-only": [
        "if (was.pid !== ending.pid || (was.occupant ?? null) !== ending.occupant)",
        "if (was.pid !== ending.pid)",
      ],
      "core-missing-foreground": [
        'return known && foreground === nowForeground ? null : "changed";',
        'return !known || foreground === nowForeground ? null : "changed";',
      ],
      // A child started after the confirmation passes unnamed.
      "core-kill-plan-once": [
        "if (!was)\n      return `${ending.name ?? ending.address} would end too, and you did not confirm it.`;",
        "if (!was) continue;",
      ],
      // World attaches as a typing viewer: it would lead core's size.
      "core-watch-interactive": [
        "    observe: true,\n    resize_notifications: true,",
        "    observe: false,\n    resize_notifications: true,",
      ],
      // An unconfirmed path is watched anyway: paints at an unknown grid.
      "core-watch-unconfirmed": [
        "if (reply.resize_notifications !== true)",
        "if (false)",
      ],
      // The page draws without adopting core's grid first.
      "core-watch-order": [
        "        this.surface.resize(cols, rows);",
        "        void cols;",
      ],
      // The key that opened the seat is sent again after the attach.
      "core-typing-replay": [
        "    for (const waiting of queue) this.input(waiting);",
        "    for (const waiting of [...queue.slice(0, 1), ...queue]) this.input(waiting);",
      ],
      // A new size goes to the open seat as a RESIZE: core counts it as a
      // touch, so World takes the size from the app's pane.
      "core-seat-resize": [
        "    if (this.opening || sameSize(this.seatSize, size)) return;",
        "    if (this.opening || sameSize(this.seatSize, size)) return;\n    if (this.seat) {\n      this.seat.resize(size);\n      this.seatSize = { ...size };\n      return;\n    }",
      ],
      // The old seat leaves before the new one is answered: core goes
      // headless (or to the pane) between them.
      "core-seat-gap": [
        "    this.opening = { ...size };\n    this.deps.open(size);",
        "    if (this.seat) {\n      this.leave(this.seat, this.touched);\n      this.seat = null;\n      this.seatSize = null;\n      this.touched = false;\n    }\n    this.opening = { ...size };\n    this.deps.open(size);",
      ],
    };
    const [guard, replacement] = guards[fault]!;
    assert.equal(original.split(guard).length, 2, `${fault} target changed`);
    contents = original.replace(guard, replacement);
  } else if (name === "agent-move") {
    const guards: Record<string, [string, string]> = {
      // The second recheck before the close goes: a source that changed
      // while the desk moved is closed anyway.
      primary: [
        '      rehomed = true;\n      await recheck("after-rehome");',
        "      rehomed = true;",
      ],
      // An unreadable source after a lost close counts as still running,
      // so the copy is closed and the agent may be left nowhere.
      "move-assume-alive": [
        "      () => null,\n    );\n    log(",
        "      () => true,\n    );\n    log(",
      ],
      // Codex starts beside its open original: the copy waits on a lock.
      "move-start-first-codex": ['new Set(["codex"])', "new Set<string>()"],
      // A copy that reported another conversation is kept.
      "move-no-fork-guard": [
        "if (copySession && copySession !== session) {",
        "if (false) {",
      ],
      // Two views of one runtime are handed off by kill and resume.
      "move-native-handoff": [
        "    deps.sameRuntime?.(from.connection_id, to.connection_id)",
        "    false",
      ],
      // A chained move acts before the first one settled.
      "move-no-settle": [
        '  if (settling) refuse(settlingMessage("This agent", settling), "settling");\n',
        "",
      ],
    };
    const [guard, replacement] = guards[fault]!;
    assert.equal(original.split(guard).length, 2, `${fault} target changed`);
    contents = original.replace(guard, replacement);
  } else if (name === "herdr-core-seen") {
    const guards: Record<string, [string, string]> = {
      // The browser shares a turn on every update, not once per look.
      "seen-forget-look": [
        "if (target.stale || this.looked.get(key) === target.turn) continue;",
        "if (target.stale) continue;",
      ],
      // A hidden or unfocused page still decides.
      "seen-hidden-look": ["    if (foreground)\n", "    if (true)\n"],
      // A host that is not current still decides.
      "seen-stale-look": [
        "if (target.stale || this.looked.get(key) === target.turn) continue;",
        "if (this.looked.get(key) === target.turn) continue;",
      ],
      // The service writes over a label another client changed meanwhile.
      "seen-blind-write": ["  if (shared !== expected) return null;\n", ""],
    };
    const [guard, replacement] = guards[fault]!;
    assert.equal(original.split(guard).length, 2, `${fault} target changed`);
    contents = original.replace(guard, replacement);
  } else if (name === "world-write-path") {
    const guards: Record<string, [string, string]> = {
      // The epoch fence: a read that began before the host's last change
      // is applied anyway and may settle a command with an old value.
      primary: ["} else if (!this.admitted(work)) {", "} else if (false) {"],
      // Compare-and-set: a change over a value the browser saw before
      // another change is sent anyway.
      "write-cas": ["if (input.expected !== current)", "if (false)"],
      // A settle that leaves the value unchanged publishes no revision.
      "write-settle-publish": [
        "if (changed || settled) this.revision += 1;",
        "if (changed) this.revision += 1;",
      ],
    };
    const [guard, replacement] = guards[fault]!;
    assert.equal(original.split(guard).length, 2, `${fault} target changed`);
    contents = original.replace(guard, replacement);
  } else if (name === "share-task-ownership") {
    const guards: Record<string, [string, string]> = {
      // The person a task was offered to accepts it while a run is going.
      primary: [
        "      if (task.run) return refuse(RUN_GOING);\n      return next(withoutOffer(task), {",
        "      return next(withoutOffer(task), {",
      ],
      // A second run is claimed while the task's run is going.
      "share-one-run": [
        "      if (task.run)\n        return refuse(\n          `${task.run.by.name} is running",
        "      if (false)\n        return refuse(\n          `${task.run.by.name} is running",
      ],
      // Accept answers stored but changes neither owner nor offer.
      "share-false-accept": [
        "      return next(withoutOffer(task), {\n        owner: me,",
        "      return next(task, {\n        owner: task.owner,",
      ],
    };
    const [guard, replacement] = guards[fault]!;
    assert.equal(original.split(guard).length, 2, `${fault} target changed`);
    contents = original.replace(guard, replacement);
  } else if (name === "share-driver-lock") {
    const guards: Record<string, [string, string]> = {
      // A second person takes a terminal someone is still driving.
      primary: [
        "if (driver && !samePerson(driver.by, me) && !action.lapsed)",
        "if (false)",
      ],
      // Another person's agent is driven without its owner's agreement.
      "share-agent-agreement": [
        "  if (samePerson(run.owner, me)) return null;",
        "  return null;",
      ],
      // The input check refuses everything, the driver's own input too.
      "share-input-refused": [
        "    return driveRefusal(entry ?? {}, ports.me(), hold.scopes, occupant);",
        '    return "refused";',
      ],
    };
    const [guard, replacement] = guards[fault]!;
    assert.equal(original.split(guard).length, 2, `${fault} target changed`);
    contents = original.replace(guard, replacement);
  } else if (name === "agent-identity") {
    const guards: Record<string, [string, string]> = {
      // An ambiguous listing (a terminal shown twice) still updates what
      // each reply derives, so a held agent shows live.
      primary: [
        "if (!observation || agentObservationAmbiguous(observation)) {",
        "if (!observation) {",
      ],
      // A closed terminal leaves every agent away, even one with nothing
      // to resume, so it never ends.
      "identity-end": [
        'type: agent.conversation ? "leave" : "end",',
        'type: "leave" as const,',
      ],
      // Two live agents claiming one conversation are not in conflict.
      "identity-conflict": [
        "(claims.get(agent.conversation) ?? 0) > 1",
        "(claims.get(agent.conversation) ?? 0) > 2",
      ],
    };
    const [guard, replacement] = guards[fault]!;
    assert.equal(original.split(guard).length, 2, `${fault} target changed`);
    contents = original.replace(guard, replacement);
  } else if (name === "ide-lifecycle") {
    const guards: Record<string, [string, string]> = {
      // An open queued behind another operation runs on a connection that
      // changed or went away meanwhile.
      "ide-queue": [
        "if (\n        this.options.admits?.({\n          provider: request.provider,",
        "if (\n        false &&\n        this.options.admits?.({\n          provider: request.provider,",
      ],
      // A start keeps the epoch of the look it overtook, so that look's
      // answer forgets a server the start may have launched.
      "ide-start-epoch": [
        "const epoch = (instance.epoch = ++this.epochs);\n    const result = await this.run(this.target(instance), script, {",
        "const epoch = instance.epoch;\n    const result = await this.run(this.target(instance), script, {",
      ],
    };
    const [guard, replacement] = guards[fault]!;
    assert.equal(original.split(guard).length, 2, `${fault} target changed`);
    contents = original.replace(guard, replacement);
  } else if (name === "effect-recovery") {
    if (fault === "effect-authorization") {
      const guard = /await driver\.authorize\((claimed|current)\)/g;
      assert.equal(
        [...original.matchAll(guard)].length,
        2,
        "effect authorization boundaries changed",
      );
      contents = original.replace(guard, '"allowed"');
    } else if (fault === "effect-generation") {
      const guard = "targets: resolution.targets,";
      assert.equal(
        original.split(guard).length,
        3,
        "effect target qualification boundaries changed",
      );
      contents = original.replaceAll(
        guard,
        "targets: resolution.targets.map(target => ({ ...target, fence: { ...target.fence, generation: fence.attempt > 1 ? 999 : target.fence.generation } })),",
      );
    } else if (fault === "effect-not-sent") {
      const guard =
        /not_sent:\s*!row\.ever_dispatched &&\s*\["refused", "cancelled"\]\.includes\(legacy\.state\),/;
      assert.match(original, guard, "not-sent evidence boundary changed");
      contents = original.replace(
        guard,
        'not_sent: Boolean(row.ever_dispatched) || ["refused", "cancelled"].includes(legacy.state),',
      );
    } else {
      const guard = "idempotency_key: claimed.contract!.idempotency_key,";
      assert.equal(
        original.split(guard).length,
        2,
        "durable key boundary changed",
      );
      contents = original.replace(
        guard,
        "idempotency_key: claimed.contract!.idempotency_key + (claimed.attempt > 1 ? '-retry' : ''),",
      );
    }
  } else if (name === "binding-resolution") {
    const mutations = {
      primary: [
        /evidence\.terminals\.some\(\(id\) =>\s*entity\.terminals\.includes\(id\)\)/,
        "true",
      ],
      "binding-duplicate": [/if \(duplicate\)/, "if (false && duplicate)"],
      "binding-listing-move": [
        /policy\.listingMove && witnessed\.length === 1/,
        "witnessed.length === 1",
      ],
      "binding-absence": [/bindingPolicies\[policy\]\.listingAbsence/, "true"],
      "binding-partial": [
        /if \(!event\.complete\)\s*return finish\("unresolved"\);/,
        'if (!event.complete) { binding.native_id = "unverified"; return finish("unresolved"); }',
      ],
      "binding-authority": [/state === "attached"/, "true"],
    } as const;
    const [guard, replacement] = mutations[fault as keyof typeof mutations];
    assert(guard.test(original), "binding mutation guard changed");
    contents = original.replace(guard, replacement);
  } else if (name === "observation-base") {
    if (fault === "incarnation-reset") {
      const guard = /const held =\s*state.serviceIncarnation === incarnation/;
      assert.match(original, guard);
      contents = original.replace(guard, "const held = true");
    } else {
      const guard =
        "previous.generation === connection.generation &&\n          previous.generation === connection.snapshot_generation";
      assert.equal(original.split(guard).length, 2);
      contents = original.replace(guard, "true");
    }
  } else if (name === "ranger-recovery") {
    const guard =
      "const save = db.transaction((state: SavedTaskState) =>\n      write(validate(state)),\n    );";
    assert.equal(
      original.split(guard).length,
      2,
      "Ranger transaction boundary changed",
    );
    contents = original.replace(
      guard,
      "const save = { immediate: (state: SavedTaskState) => write(validate(state)) };",
    );
  } else if (name === "ranger-authority") {
    const guard = "lease.isCurrent() && (!authorized || authorized())";
    assert.equal(
      original.split(guard).length,
      2,
      "Ranger live authorization changed",
    );
    contents = original.replace(guard, "lease.isCurrent()");
  } else if (name === "creation-flow") {
    if (fault === "admission-fence") {
      const guard =
        "if (state.invalidReason) return finish(new Error(state.invalidReason));";
      assert.equal(
        original.split(guard).length,
        2,
        "created admission fence changed",
      );
      contents = original.replace(
        guard,
        "if (false) return finish(new Error(state.invalidReason));",
      );
    } else {
      const guard = "owner.connectionId,\n    owner.runtimeGeneration,";
      assert.equal(
        original.split(guard).length,
        2,
        "creation owner key changed",
      );
      contents = original.replace(
        guard,
        '"synthetic-shared-owner",\n    owner.runtimeGeneration,',
      );
    }
  } else if (name === "chunk-assembly") {
    if (fault === "chunk-index") {
      const guard = "chunk.index !== (pending.chunks?.parts.length ?? 0)";
      assert.equal(
        original.split(guard).length,
        2,
        "assembly index guard changed",
      );
      contents = original.replace(guard, "false");
    } else {
      const guard =
        "ws.onmessage = (ev) => {\n      if (this.ws !== ws) return;";
      assert.equal(
        original.split(guard).length,
        2,
        "old-socket receive guard changed",
      );
      contents = original.replace(guard, "ws.onmessage = (ev) => {");
    }
  } else if (name === "chunk-credits") {
    if (fault === "credit-index") {
      const guard = "if (waiting && waiting.index === admitted.index) {";
      assert.equal(
        original.split(guard).length,
        2,
        "credit index guard changed",
      );
      contents = original.replace(guard, "if (waiting) {");
    } else {
      const storage = "new WeakMap<object, Map<string, Transfer>>()";
      const guard = "this.sockets.get(socket)?.get(admitted.id)";
      assert.equal(original.split(storage).length, 2);
      assert.equal(original.split(guard).length, 2);
      contents = original
        .replace(storage, "new Map<object, Map<string, Transfer>>()")
        .replace(
          guard,
          "[...this.sockets.values()].map(transfers => transfers.get(admitted.id)).find(transfer => transfer?.waiting?.index === admitted.index)",
        );
    }
  } else if (name === "runtime-drain") {
    contents = removeRuntimeStartGuard(
      original,
      fault === "background-guard" ? "background" : "transport",
    );
  } else if (name === "runtime-leases" || name === "runtime-control") {
    const guard =
      'entry.state === "ready" && this.isCurrent(entry, generation, runtime)';
    assert.equal(
      original.split(guard).length,
      2,
      "lease mutation target changed",
    );
    contents = original.replace(guard, 'entry.state === "ready"');
  } else if (name === "browser-refresh" || name === "browser-preparation") {
    if (fault === "qualified-generation") {
      const guard =
        ".connection(connection.connectionId, connection.generation)";
      assert.equal(
        original.split(guard).length,
        2,
        "qualified generation target changed",
      );
      contents = original.replace(
        guard,
        ".connection(connection.connectionId)",
      );
    } else if (fault === "selected-hint") {
      const guard = "selected_connection_id: this.selectedConnectionId";
      assert.equal(
        original.split(guard).length,
        2,
        "selected hint target changed",
      );
      contents = original.replace(
        guard,
        'selected_connection_id: "synthetic-unowned"',
      );
    } else if (fault === "retired-owner") {
      const guard =
        "this.client\n              .connection(connection.connectionId, connection.generation)\n              .isCurrent()";
      assert.equal(
        original.split(guard).length,
        2,
        "owner revalidation target changed",
      );
      contents = original.replace(guard, "true");
    } else if (fault === "catalogue") {
      const getter = "get = () => this.state;";
      assert.equal(
        original.split(getter).length,
        2,
        "catalogue mutation target changed",
      );
      contents = original.replace(
        getter,
        "get = () => ({ ...this.state, connections: [] });",
      );
    } else {
      assert(original.includes("observationEpoch !== this.observationEpoch"));
      assert(original.includes("observationEpoch === this.observationEpoch"));
      contents = original
        .replaceAll("observationEpoch !== this.observationEpoch", "false")
        .replaceAll("observationEpoch === this.observationEpoch", "true")
        .replaceAll("epoch !== this.observationEpoch", "false")
        .replaceAll("epoch === this.observationEpoch", "true");
    }
  } else {
    const guard = "const admitted = ordered.filter(relevant).slice(0, bound);";
    assert.equal(
      original.split(guard).length,
      2,
      "allocator mutation target changed",
    );
    contents = original.replace(
      guard,
      `return ordered.slice(0, bound);\n${guard}`,
    );
  }
  // Substitute exactly one source module in an ignored bundle. Never mutate the
  // checkout or put faulty code in the application dependency graph.
  let substituted = false;
  const bundle = await Bun.build({
    entrypoints: [
      resolve(
        root,
        name === "effect-recovery"
          ? "quint/effect-subjects.ts"
          : name === "creation-flow"
            ? "quint/creation-subjects.ts"
            : name === "herdr-core-runtime"
              ? "quint/herdr-core-subjects.ts"
              : name === "herdr-core-seen"
                ? "quint/herdr-core-seen-subjects.ts"
                : name === "ide-lifecycle"
                  ? "quint/ide-lifecycle.ts"
                  : name === "observation-base"
                    ? "quint/observation-subjects.ts"
                    : name === "world-write-path"
                      ? "quint/world-write-path.ts"
                      : name === "agent-identity"
                        ? "quint/agent-identity.ts"
                        : name === "share-task-ownership"
                          ? "quint/share-task-ownership.ts"
                          : name === "share-driver-lock"
                            ? "quint/share-driver-lock.ts"
                            : owner,
      ),
    ],
    target: "bun",
    plugins: [
      {
        name: "quint-negative-control",
        setup(build) {
          build.onLoad({ filter: /\.ts$/ }, (args) => {
            if (args.path !== resolve(root, owner)) return;
            substituted = true;
            return { contents, loader: "ts" };
          });
        },
      },
    ],
  });
  assert(
    bundle.success && substituted,
    "implementation mutation bundle failed",
  );
  const path = resolve(output, `${name}-${fault}-implementation-mutant.mjs`);
  await writeFile(path, await bundle.outputs[0]!.text());
  return path;
}
