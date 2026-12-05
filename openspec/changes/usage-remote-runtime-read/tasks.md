## Implementation and focused evidence

- [x] Read remote host files through the runtime: core `file.read` and `machine.exec` argv; TUI `sh` over SSH.
- [x] Run the collector in World for remote hosts; keep the parser cache in World per runtime generation.
- [x] Read the account login file on the host and make the request in World; the token only in the header.
- [x] Read the status-line cache only on World's own computer.
- [x] Remove the remote Bun/Node program.
- [x] Test a host with only `sh` (no Bun, Node or Python) over both runtimes, a signed-out host, and secret markers.
- [x] Update the usage guide and the world-usage notes.

## Acceptance

- [ ] Full PR CI, independent review and owner acceptance; archive after acceptance.
