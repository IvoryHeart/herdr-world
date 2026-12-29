## 1. Service

- [x] 1.1 Never give up on a retryable failure of a saved host; reset the backoff after a stable connection; classify tunnel socket waits as retryable. Verify in `server/src/connections/profile-service.test.ts` and `server/src/terminal/ssh-tunnel.test.ts`.
- [x] 1.2 Publish `retry_at`, `reason` and `reconnect` on a host's authority. Verify in `web/src/world/hostConnection.test.ts` and `server/src/world/world-cross-view.test.ts`.
- [x] 1.3 `connections.reconnect_host` and `herdr-world connections reconnect <id>`. Verify in `server/src/connections/host-service.test.ts` and `server/src/cli/host-connections.test.ts`.

## 2. Views

- [x] 2.1 One `HostConnectionNotice` in Town (section strip, peek), Board (host list, peek), the profile and the agent window. Verify in `web/src/world/HostConnectionNotice.dom.test.tsx`.
- [x] 2.2 Find and the CLI host list use the same words. Verify in `web/src/world/worldCommandBox.test.tsx` and `server/src/cli/host-connections.test.ts`.
- [x] 2.3 Settings › Connections and Integrations offer Reconnect on a down host. Verify in `web/src/connectionProfiles.test.ts`.
- [x] 2.4 Every browser and the CLI agree, and recover without a reload. Verify in `server/src/world/world-cross-view.test.ts`.
