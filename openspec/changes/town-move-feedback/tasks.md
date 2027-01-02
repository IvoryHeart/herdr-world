## 1. Service

- [x] 1.1 Read a command's host at once after its acknowledgement and publish without other hosts. Verify in `server/src/service/world-move-read.test.ts`.
- [x] 1.2 Send a waiting aggregate reply when a command settles. Verify in `server/src/service/world-move-read.test.ts`.
- [x] 1.3 Publish a host's topology without waiting for its agents' transcripts. Verify in `server/src/world/late-facts.test.ts` and `server/src/world/host-read.test.ts`.

## 2. Town

- [x] 2.1 Keep the progress note until the move ends; name the room in the result. Verify in `web/src/world/town/TownToasts.dom.test.tsx` and `web/src/world/town/coreTownMoves.test.ts`.
- [x] 2.2 Say why a drop during another move does nothing. Verify in `web/src/world/town/coreTownMoves.test.ts` and `web/src/world/town/townTeamActions.test.ts`.
- [x] 2.3 Draw, bring into view and mark the moved desk. Verify in `web/src/world/town/townMovedDesk.dom.test.ts`.
