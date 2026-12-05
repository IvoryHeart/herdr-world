## 1. Service

- [x] 1.1 Save herdr-core agents' turns as agent `turn` facts, bounded per connection; verify seating, refusal, ended agents and the cap in `server/src/storage/agent-turns.test.ts`.
- [x] 1.2 Carry saved turns across a restart or new generation and take them over only for the same occupant and session; verify in `server/src/world/world-finishes.test.ts`.
- [x] 1.3 Every view and the CLI show the same finished and waiting agents after a simulated restart, and a review deletes the saved finish; verify in `server/src/world/world-cross-view.test.ts`.
