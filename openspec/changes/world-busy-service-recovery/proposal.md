# Proposal

## Why

One late heartbeat answer tore down every open page's socket while the service
was briefly busy. Each page then fetched everything again, adding load, and
Chat meanwhile said things that were not true: "No messages yet." before its
first read, and integration-install advice for a pane Herdr had reported bound
(#1669).

## What Changes

- A late `bridge.ping` on an open socket marks World busy instead of
  reconnecting; the page reconnects only after a longer silence or when the
  socket is no longer open, and staggers its catch-up reads.
- A reconnect keeps the World, Desk and Chat a page shows until new reads land.
- Chat says it is loading until its first history read completes.
- A `no_session` answer for a pane World saw bound is re-checked and keeps the
  shown conversation; install advice is only for a pane never seen bound.
- The service logs page socket opens and closes, and a lost agent session, at
  info.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `bridge-access`: busy-service heartbeat grace, reconnect without blanking and
  socket logs.
- `world-surfaces/chat`: loading versus empty, and transient missing sessions.

## Impact

Browser heartbeat and reconnect (`web/src/api.ts`, `web/src/bridgeHeartbeat.ts`),
Chat (`web/src/components/AgentChat.tsx`, `web/src/components/chat/sessionRecheck.ts`,
`web/src/components/useAgentHistoryWindow.ts`) and service logs. No storage,
authority or write-path change; session evidence is World's published leaf
fingerprint and the Chat's own qualified shown answer.
