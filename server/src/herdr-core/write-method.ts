/**
 * The writes World makes, each built from a typed verb below: start a
 * program (`terminal.run`), keep/adopt it (`terminal.keep`, `doc.set`), end it
 * (`terminal.kill`) and set compatibility/shared labels. None is
 * required for observation: on a core without one, that action fails and
 * World keeps observing. World's own float shells (`float-shell.ts`) also
 * view theirs (`terminal.attach`). Agent input uses native send/keys
 * (delivery.ts). `terminal.put` hands a launch its per-launch MCP file,
 * kept beside its terminal and removed with it by core: the one thing World
 * leaves on another host (towns-per-host D4). Never `machine.*`, `file.*` or
 * `server.stop`/`restart` here; a host's harness files are read through
 * `CoreClient.hostFiles` alone (agent-university D5).
 */
export type CoreWriteMethod =
  | "doc.set"
  | "terminal.keep"
  | "terminal.run"
  | "terminal.kill"
  | "terminal.label"
  | "terminal.send"
  | "terminal.keys"
  | "terminal.put";
