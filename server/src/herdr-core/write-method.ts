/**
 * The writes World makes, each built from a typed verb below: start a
 * program (`terminal.run`), keep/adopt it (`terminal.keep`, `doc.set`), end it
 * (`terminal.kill`) and set compatibility/shared labels. None is
 * required for observation: on a core without one, that action fails and
 * World keeps observing. World's own float shells (`float-shell.ts`) also
 * view theirs (`terminal.attach`). Agent input uses native send/keys
 * (delivery.ts). Never `machine.*`, `file.*`, `server.stop`/`restart` or
 * `terminal.put` here; a host's harness files are read and per-launch files
 * written through `CoreClient.hostFiles` alone (agent-university D5, D7).
 */
export type CoreWriteMethod =
  | "doc.set"
  | "terminal.keep"
  | "terminal.run"
  | "terminal.kill"
  | "terminal.label"
  | "terminal.send"
  | "terminal.keys";
