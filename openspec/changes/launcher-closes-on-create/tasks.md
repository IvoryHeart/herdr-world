## Implementation

- [x] Reproduce in an isolated runtime: a Claude start in an untrusted folder
      returns uncertain with its terminal while the dialog stays open.
- [x] Close New agent and open the terminal for every created outcome; keep
      failures and terminal-less outcomes open with their reason.
- [x] Unit test for the created-terminal rule; browser fixture checks for a
      created-but-waiting start, a failure and an unconfirmed start.
- [x] Update `world-surfaces` notes.
