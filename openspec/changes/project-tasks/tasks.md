## 1. Service

- [x] 1.1 Read `package.json` scripts and `.vscode/tasks.json` on the room's host; verify parsing, JSONC, an unreadable file and an unsupported task in unit tests.
- [x] 1.2 Start a run in a new terminal on the room's connection and generation in both runtimes; verify shell-not-ready, reuse, a changed command and a lost connection with fake ports.
- [x] 1.3 Report start, exit code and seconds onto the run's own terminal; verify the wrapper in a real shell with fake runtime CLIs, and once each against a throwaway Herdr session and herdr-core.
- [x] 1.4 Publish `task_run` per terminal, unknown on a stale host, and failed runs in the finished set; verify in the cross-view test (Town, Board, Desk, CLI).

## 2. Browser

- [x] 2.1 Run dialog showing the exact command; entry points in Town's plaque, Board's room bar, Code's bar and search.
- [x] 2.2 Run state on Town's desk, Board's card and Desk; Run again and Ask agent to fix (prefill only).
