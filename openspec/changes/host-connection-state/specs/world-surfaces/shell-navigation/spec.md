## ADDED Requirements

### Requirement: One connection-state treatment in every view

Every view SHALL show a host that is not connected from World's published connection state, the same way, on desktop and phone. That covers Town, Board, Desk, Spaces, the agent window, the host list, Find, Settings › Connections and the CLI. A reconnecting host SHALL show "Reconnecting…" with the next try or "Trying now". A host in error SHALL show "Can't reach <host>" with its reason. Either SHALL offer Reconnect when World published that it can try now.

#### Scenario: A host is down in two browsers

- **WHEN** buildbox is reconnecting, two browsers show Town and Board, and the CLI lists hosts
- **THEN** each shows "Reconnecting…" with the same next try and a Reconnect button, and the CLI prints the same next try, reason and how to reconnect

### Requirement: Stale while down, live on recovery

While a host is down, its terminals and agents SHALL show their last known state, marked stale and without actions. No view SHALL show a "can't be displayed" error for it. When World publishes the host again, every view SHALL return to the live host by itself, without a page reload.

#### Scenario: The host comes back

- **WHEN** World publishes buildbox ready again
- **THEN** every view drops the notice, and clicking one of buildbox's terminals opens it without a page reload
