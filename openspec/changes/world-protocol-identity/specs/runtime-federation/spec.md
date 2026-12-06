## ADDED Requirements

### Requirement: Service incarnation fences observation

World SHALL generate a new random service incarnation at each start and SHALL send it in
the WebSocket hello as `service_incarnation`.

#### Scenario: Observation fences across service starts

- **WHEN** World exchanges observation bases, cursors or captures
- **THEN** Every observation base, subscription cursor
  and persisted capture that names a runtime generation SHALL also name the incarnation.
  World SHALL NOT accept a base, cursor or capture from another incarnation as current:
  - a base from another incarnation SHALL receive complete observation;
  - a cursor from another incarnation SHALL receive an explicit reset;
  - a captured runtime generation SHALL NOT match a runtime of the current process.

  Connection ID, runtime generation, service incarnation, transport epoch, observation
  epoch, subscription generation and source revision SHALL remain separate fields, and
  none SHALL substitute for another.

#### Scenario: Two processes both reach generation 1
- **WHEN** World restarts and a host's new runtime again has generation 1
- **THEN** a base, cursor or persisted capture naming generation 1 of the previous
  incarnation does not match it, and the browser receives complete observation for every
  host

#### Scenario: A reply crosses a restart
- **WHEN** a reply or token issued before a restart reaches a browser connected to the
  restarted service
- **THEN** the browser rejects it and keeps only observation admitted from the current
  incarnation

### Requirement: Changed-host observation replacement

When the hello advertises `world_observation_v1`, a browser's aggregate observation
request SHALL name the base it holds:
- the service incarnation;
- for each admitted host, its connection ID, runtime generation and host token.

#### Scenario: Based host replacement and repair

- **WHEN** a browser requests aggregate observation
- **THEN** A host token SHALL identify one host's projected observation for one runtime generation,
  and equal tokens SHALL mean identical projected content.

  Each reply SHALL name the service incarnation and each host's token. For each catalogue
  host the service SHALL send the complete host observation, except when the incarnation,
  generation and token all equal the base. In that case it SHALL send an unchanged
  confirmation:
  - the host's current state, generation, staleness, actionability and errors;
  - its token;
  - no topology.

  The browser SHALL apply each reply as one publication and SHALL reuse its retained host
  for each unchanged confirmation. A confirmation SHALL NOT restore actionability that the
  browser's own qualification has retired.

  The following SHALL produce complete host observation through the existing bounded
  snapshot path:
  - an unknown or missing base;
  - a changed generation;
  - a changed incarnation.

  A reply that confirms a host the browser no longer holds SHALL be discarded and
  followed by a request without a base. A request without a base SHALL receive today's
  complete reply, and a service that rejects a base SHALL receive no further bases on
  that socket.

#### Scenario: One host changes
- **WHEN** one agent's status changes on one of three hosts and the browser refreshes
  with its base
- **THEN** the reply carries that host's complete observation and unchanged
  confirmations for the other two, and the browser keeps the other two hosts' objects

#### Scenario: Nothing changed
- **WHEN** a refresh finds every host's generation and token equal to the base
- **THEN** no host topology is sent and the browser rebuilds nothing

#### Scenario: Base from another incarnation
- **WHEN** a browser sends a base whose incarnation differs from the service's
- **THEN** every host is sent complete, and the browser drops every retained host before
  applying the reply

#### Scenario: Host retired while the request was in flight
- **WHEN** the browser retires a host's runtime generation after sending its base and
  the reply confirms that host unchanged
- **THEN** the host keeps its content but stays stale and non-actionable until a current
  generation is admitted

#### Scenario: Confirmation for a host the browser dropped
- **WHEN** a reply confirms a host the browser no longer holds
- **THEN** the browser discards the whole reply and sends one request without a base

#### Scenario: Client without a base
- **WHEN** an older browser requests aggregate observation without a base
- **THEN** it receives a complete reply as before

### Requirement: Herdr observation baseline

The service SHALL treat Herdr events as invalidation, not as an authoritative replica,
and SHALL NOT apply event payloads, buffered or live, to the observed model.
- Every event SHALL invalidate its host for a complete re-list.
- Reads MAY start before the event subscription is acknowledged.

#### Scenario: Herdr invalidation and reconciliation

- **WHEN** World observes Herdr reads and events
- **THEN** Every acknowledgement,
    including one after a reconnect, SHALL force a reconciling re-list of that host.
  - A topology-dirtied read SHALL fail the hard-invalidation epoch fence instead of
    being admitted as current. Without an admitted snapshot it SHALL expose null,
    non-actionable topology, and SHALL request a follow-up read.
  - An activity-only dirty read MAY be published, and another read SHALL follow it.
  - Lost events and re-acknowledgement SHALL invalidate the host and re-list it without
    retiring runtime ownership. Runtime replacement and connection loss retire
    actionability under the existing qualified-admission rules.
  - Closure of an acknowledged subscription SHALL immediately invalidate the owning
    connection's observation and retain its last topology as stale and non-actionable.
    Only a new acknowledgement followed by an admitted reconciling re-list SHALL
    restore actionability; neither continuing events nor fallback refreshes SHALL
    restore it before that boundary. Closure SHALL NOT retire runtime ownership.

#### Scenario: A pane moves
- **WHEN** Herdr reports a pane move, which can change the pane's ID
- **THEN** the service re-lists the host and does not apply the event's payload

#### Scenario: Events were lost
- **WHEN** Herdr reports lost events or the subscription is re-acknowledged
- **THEN** the service invalidates and re-lists that host without retiring runtime
  ownership; after a subscription closure its controls stay unavailable until the
  re-acknowledgement's reconciling re-list is admitted

#### Scenario: Topology events during successive reads
- **WHEN** topology events arrive during a host read and its follow-up
- **THEN** both reads are rejected as current, follow-up reads still progress, and
  the first clean read after topology settles restores current, actionable topology

#### Scenario: Activity during successive reads
- **WHEN** only activity invalidations arrive during a host read and its follow-up
- **THEN** both reads can publish, each remains dirty for the next request, and a
  clean read is cached normally

#### Scenario: Subscription closes
- **WHEN** a ready host's subscription closes after its acknowledgement
- **THEN** closure is logged and retried, and Town, Desk and the CLI keep the last
  topology visible as stale and non-actionable, including when a read or publication
  was already in flight
- **AND** re-acknowledgement forces a complete re-list; only its admitted result
  restores current topology and actions, with the same connection and generation
- **AND** healthy sibling connections retain their own authority; a replacement
  generation never inherits the retired subscription's recovery barrier

#### Scenario: Event subscription keeps failing
- **WHEN** a ready host's event subscription has not yet been acknowledged and keeps failing
- **THEN** the host stays readable and actionable through the existing fallback refresh,
  and each later acknowledgement forces a reconciling re-list
- **BUT** retries after an acknowledged subscription closes SHALL retain stale,
  non-actionable topology until a new acknowledgement and admitted re-list

### Requirement: World subscriptions with cursors

When the hello advertises `world_subscriptions`, a browser SHALL be able to subscribe to
a named query with schema-validated parameters and receive a bootstrap followed by
ordered change batches.

#### Scenario: Subscription delivery, resume and release

- **WHEN** a browser uses a World subscription
- **THEN** Each delivery SHALL carry its subscription generation. Each batch SHALL carry a cursor
  of service incarnation, subscription generation and World sequence, meaning the client's
  state reflects every change up to that sequence. A client SHALL apply each batch as one
  unit.

  When a client resubscribes with a cursor, the service SHALL continue from the next
  change if all of these hold:
  - the cursor's incarnation is current;
  - its sequence is within retained history;
  - its query and parameters are unchanged.

  Otherwise the service SHALL send an explicit reset followed by a new bootstrap.

  A client SHALL discard deliveries from an older subscription generation or incarnation.
  A service SHALL refuse an unknown query or invalid parameters without acquiring
  anything. Unsubscribing or losing the socket SHALL release the subscription's interests.

#### Scenario: Resume within history
- **WHEN** a browser reconnects to the same service and resubscribes with a cursor still
  within retained history
- **THEN** it receives only the changes after its cursor and no bootstrap

#### Scenario: Resume beyond history
- **WHEN** a browser resubscribes with a cursor older than retained history
- **THEN** it receives a reset and a complete bootstrap, never a partial stream

#### Scenario: Service restarted
- **WHEN** a browser resubscribes with a cursor from a previous incarnation
- **THEN** it receives a reset and a complete bootstrap

#### Scenario: Stale delivery after a reset
- **WHEN** a delivery from the previous subscription generation arrives after a reset
- **THEN** the client discards it

#### Scenario: Invalid query
- **WHEN** a browser subscribes to an unknown query or with invalid parameters
- **THEN** the service refuses it and acquires nothing

### Requirement: Watched, paged and credited bootstrap

**Watch and watermark.** A subscription's bootstrap SHALL install the change watch for
its query and capture its watermark in one step, so that no change falls between them.

#### Scenario: Bootstrap pages, credit and repair

- **WHEN** World bootstraps a subscription
- **THEN** **Pages.** Bootstrap rows SHALL be the query's state at the watermark, sent in pages.
  Each page SHALL:
  - contain whole rows;
  - stay within a byte bound counted as sent on the wire;
  - be sent only against a credit for that socket, subscription generation and page
    number.

  **Ordering.** Changes after the watermark SHALL follow the bootstrap, in order and once.

  **Credit ownership.** A credit from another socket, subscription generation or page
  number SHALL NOT release a page. A reset SHALL retire the bootstrap's pending credits.

  **Concurrency.** At most two bootstraps per socket SHALL transfer at once.

  **Repair path.** The complete snapshot path SHALL stay available for repair until a
  reviewed replacement closes the same claims.

#### Scenario: Change during bootstrap
- **WHEN** a row changes after the watermark and before the last page is sent
- **THEN** the client receives the change once, after the bootstrap

#### Scenario: Foreign credit
- **WHEN** a credit names another socket, subscription generation or page number
- **THEN** no page is released for it

#### Scenario: Reset during bootstrap
- **WHEN** a subscription is reset while pages are pending
- **THEN** its pending credits are retired and no page from the old generation is applied

#### Scenario: Dense repair case
- **WHEN** a browser bootstraps the maintained dense repair fixture
- **THEN** every page stays within the byte bound and interactive replies are not held
  behind more than one page

### Requirement: Delivery lanes

World SHALL deliver three lanes over the one World socket, beside the unchanged terminal
path:
- **Interactive** replies;
- **Durable ordered** items: asks, notices, receipts and intent status;
- **Replaceable** state rows.

#### Scenario: Lane priority and bounded backlog

- **WHEN** World delivers socket traffic
- **THEN** Lane rules:
  - Interactive replies SHALL be sent ahead of subscription traffic that has not begun
    transmitting.
  - Durable ordered items SHALL NOT be coalesced or dropped. A durable subscription that
    cannot keep up SHALL be reset and re-bootstrapped from durable state.
  - Replaceable rows MAY be coalesced only by the change composition rules.
  - A subscription whose queued bytes exceed its bound SHALL be reset. The socket SHALL be
    closed only when the terminal path's own bound requires it.

  The terminal path keeps its existing rules:
  - only self-contained repaints may replace pending repaints for the same qualified
    endpoint;
  - incremental terminal output stays ordered and complete;
  - interactive priority is limited by bytes already queued on the socket.

#### Scenario: Slow consumer
- **WHEN** a browser falls behind a busy topology subscription
- **THEN** that subscription is coalesced and, past its bound, reset, while the socket,
  its terminals and its other subscriptions continue

#### Scenario: Asks during a burst
- **WHEN** several asks are created and answered during a burst of topology changes
- **THEN** every ask change is delivered in order and none is merged or dropped

#### Scenario: Reply behind a bootstrap
- **WHEN** a command reply is ready while bootstrap pages are queued
- **THEN** the reply is sent before any page that has not begun transmitting

### Requirement: Change composition

Replaceable changes SHALL be composed only within one entity lifetime of one key:
- a complete row SHALL replace earlier rows and patches;
- patches SHALL merge as ordered field assignments, the later assignment winning;
- a delete SHALL end the lifetime.

#### Scenario: Ordered composition and lifetimes

- **WHEN** World composes replaceable changes
- **THEN** A delete followed by a recreate of the same key SHALL be delivered as the end of one
  lifetime and the start of another, never merged. Applying a delivered batch SHALL yield
  the same state as applying every original change up to that batch's cursor.

#### Scenario: Repeated status changes
- **WHEN** an agent's status changes three times before the next delivery
- **THEN** the client receives one row with the latest status and the same final state
  as applying all three

#### Scenario: Delete then recreate
- **WHEN** a key is deleted and created again before the next delivery
- **THEN** the client observes the end of the first lifetime and the start of the
  second, and drops state bound to the first

## MODIFIED Requirements

### Requirement: Incremental observation preparation

Admitted observations and document or mark changes SHALL prepare only their readers.

#### Scenario: Consumer invalidation and preparation

- **WHEN** World prepares observations or documents for views
- **THEN** Rooms SHALL reuse their prepared presentation when their observation slice and
  owner/presentation inputs are unchanged. Appearance, relations, profiles, watches,
  seen marks and Town master SHALL invalidate only the readers of the changed inputs.
  Host and World counts, attention and summaries SHALL use per-room contributions.

  A view's topology SHALL be prepared only for mounted consumers and their consumed
  Hosts/watch projection. Changes outside that projection SHALL update aggregate World
  data without preparing hidden view rooms. The Board document
  SHALL remain available for appearance and relations in all views. A newly selected
  view SHALL finish missing model preparation before presentation. Incremental output
  SHALL equal complete preparation of the same observation, documents and marks.

#### Scenario: One room changes
- **WHEN** one agent changes status in a host with ten rooms
- **THEN** only that room and dependent counts, attention and summaries are prepared,
  and the other nine rooms retain their prepared presentation

#### Scenario: Town is shown
- **WHEN** an observation is admitted while only Town is mounted
- **THEN** no Board topology is prepared, its document remains available, and switching
  to Board finishes its topology before presentation

#### Scenario: A change is outside the presented scope
- **WHEN** Town or Board is mounted and only a host, room or pane hidden by Hosts or
  watched-only changes
- **THEN** aggregate observation remains current and no unchanged presented room is
  prepared again

#### Scenario: A profile look changes
- **WHEN** a profile's look changes without an observation change
- **THEN** readers showing that profile receive the new look and unrelated readers
  retain their prepared presentation

#### Scenario: Complete preparation equivalence
- **WHEN** observations, documents and marks change in any supported sequence
- **THEN** incremental presentation equals complete preparation of the latest inputs
