## Implementation and focused evidence

- [x] Read remote host files through the runtime: core `file.read` and `machine.exec` argv; TUI `sh` over SSH.
- [x] Run the collector in World for remote hosts; keep the parser cache in World per runtime generation.
- [x] Make the account request on the host with its own `curl` (token only in curl's header input); World asks only where the host has no `curl`, the token only in the header.
- [x] Read each log's bytes from one verified open file on the host, in ranges of at most 4 MiB.
- [x] Read the status-line cache only on World's own computer.
- [x] Remove the remote Bun/Node program.
- [x] Test a host with only `sh` (no Bun, Node or Python) over both runtimes, a signed-out host, secret markers, a host without `curl`, a link swapped in after the check, and a 9 MiB whole-file read.
- [x] Update the usage guide and the world-usage notes.

## Acceptance

- [ ] Full PR CI, independent review and owner acceptance; archive after acceptance.
