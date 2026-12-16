## ADDED Requirements

### Requirement: A cross-World peer endpoint for shares only

World MAY accept peer calls from another person's World beyond loopback only for a share both Worlds hold. Each call SHALL be admitted by the endpoint id its direct connection's handshake verified and by World's own grant, and SHALL be denied otherwise. Identity SHALL NOT come from a header or an address.

#### Scenario: A verified World without a grant

- **WHEN** a World whose endpoint id the handshake verified, but which no share is pinned to, calls the peer endpoint
- **THEN** World refuses it before looking at the request body

#### Scenario: The same person from another World

- **WHEN** a World other than the one the sharer allowed calls about the share
- **THEN** World refuses it

### Requirement: Remote actors denied by default

Remote actors (a remote World, a remote person) SHALL be new actors, denied for every verb unless that verb allows them. Calls from another World SHALL be bounded in size, rate and number at once, per calling endpoint id and in total. Calls whose grant is not checked yet SHALL have their own bounded number, and SHALL NOT use up the places of calls whose World and grant were verified.

#### Scenario: A verb not allowed for remote actors

- **WHEN** Dev B's World calls a verb whose policy denies remote actors
- **THEN** World refuses it, whatever scopes the grant holds

#### Scenario: Many uninvited Worlds call

- **WHEN** uninvited Worlds hold as many calls as one World may, and Dev B calls
- **THEN** Dev A's World answers Dev B, and each uninvited call gets the one refusal

### Requirement: One peer call becomes a stream

Only `share.login` SHALL become a stream of bytes, after the same checks in the same order as every peer call and only with the scope `join`. It SHALL be bounded in size, rate and number, and SHALL end with the grant or when the endpoint stops listening.

#### Scenario: A login without join

- **WHEN** Dev B, without `join`, asks Dev A's World to open a login
- **THEN** World refuses it and starts no process

### Requirement: No public exposure

The peer endpoint SHALL be apart from the browser's origin: a direct-connection endpoint bound with this World's own key, offering its protocol only while this World has an active share of its own (an unused invitation included) or has revoked one in the last five minutes. A World that only received shares SHALL dial out only. World SHALL open no listening port of its own for peers and SHALL change no network setting of the person's.

#### Scenario: No active share

- **WHEN** Dev A's World has no active share of its own
- **THEN** no other World can connect to it

#### Scenario: The last share is revoked

- **WHEN** Dev A revokes the only share
- **THEN** for five minutes the endpoint answers only that it was revoked, and only to the World the share was pinned to, and then it takes no connections

### Requirement: Only direct peer calls

World SHALL trust only the connection's verified endpoint id for who sent a peer call. Existing routes, Host and Origin rules and CSP SHALL stay as they are; the browser SHALL stay on one World origin.

#### Scenario: The direct-connection library is missing

- **WHEN** the library for direct connections is not installed, does not load or cannot go online
- **THEN** World refuses to share or join, trusts nothing else instead, and says why in one plain sentence

### Requirement: A refused peer learns no more than it may

Every refusal of a peer request SHALL read the same, a wrong or used invitation included, except to the World a share is pinned to, or that waits to be allowed in, after its grant was checked: it SHALL be told that the share was revoked or that it was not let in, or get one of a fixed list of reason codes. Its World SHALL say a code in its own words and SHALL NOT show text the other World sent.

#### Scenario: Pair-box is stopped

- **WHEN** Dev B, holding `join`, logs in while pair-box isn't running
- **THEN** Dev B's World says that it isn't running, in its own words, until a login works

#### Scenario: Someone else asks

- **WHEN** another World makes the same request
- **THEN** it gets the one answer every refused caller gets, with no code
