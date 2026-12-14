## ADDED Requirements

### Requirement: A cross-World peer endpoint for shares only

World MAY accept peer calls from another person's World beyond loopback only for a share both Worlds hold. Each call SHALL be admitted by a verified identity (from an identity adapter, Tailscale in version 1) and by World's own grant, and SHALL be denied otherwise.

#### Scenario: Identity without a grant

- **WHEN** a tailnet peer with a verified identity but no grant calls the peer endpoint
- **THEN** World refuses it before reading the request body

#### Scenario: The same person on another computer

- **WHEN** the invited person calls from a computer other than the one that accepted the share
- **THEN** World refuses it

### Requirement: Remote actors denied by default

Remote actors (a remote World, a remote person) SHALL be new actors, denied for every verb unless that verb allows them. Calls from another World SHALL be bounded in size, rate and number at once. Calls not yet identified SHALL have their own bounded number and time, and SHALL NOT use up the places of calls whose person and grant were verified.

#### Scenario: A verb not allowed for remote actors

- **WHEN** Dev B's World calls a verb whose policy denies remote actors
- **THEN** World refuses it, whatever scopes the grant holds

#### Scenario: Uninvited computers call and are never identified

- **WHEN** three uninvited computers hold as many calls as one address may while Tailscale does not say who they are, and Dev B calls
- **THEN** Dev A's World answers Dev B, and each uninvited call is refused once its short time is up

### Requirement: One peer call becomes a stream

Only `share.login` SHALL become a stream, after the same checks in the same order as every peer call and only with the scope `join`. It SHALL be bounded in size, rate and number, and SHALL end with the grant or the listener.

#### Scenario: A login without join

- **WHEN** Dev B, without `join`, asks Dev A's World to open a login
- **THEN** World refuses it and starts no process

### Requirement: No public exposure

The peer endpoint SHALL listen apart from the browser's origin, only on this computer's own Tailscale address as Tailscale reports it, and only while this World has an active share of its own or has revoked one in the last five minutes. World SHALL NOT bind it to a wildcard, LAN or configured address, and SHALL NOT change Tailscale's settings.

#### Scenario: No active share

- **WHEN** Dev A's World has no active share of its own
- **THEN** nothing listens for peers

#### Scenario: The last share is revoked

- **WHEN** Dev A revokes the only share
- **THEN** for five minutes the endpoint answers only that it was revoked, and only to Dev B's accepted computer, and then nothing listens

### Requirement: Only direct peer calls

World SHALL refuse peer requests that came through a proxy, Tailscale Serve or Funnel, or a browser, and SHALL trust only the connection's own address for who sent them. Existing routes, Host and Origin rules and CSP SHALL stay as they are; the browser SHALL stay on one World origin.

#### Scenario: A request through Funnel or a proxy

- **WHEN** a request reaches the peer endpoint with a proxy's, Funnel's or a browser's headers
- **THEN** World refuses it without asking who sent it or reading its body

#### Scenario: Tailscale is missing, stopped or signed out

- **WHEN** Tailscale cannot say who owns the caller's address, or answers in a form World does not recognize
- **THEN** World refuses the call, trusts no header or address instead, and says why in its own integrations list

### Requirement: A refused peer learns no more than it may

Every refusal of a peer request SHALL read the same, except to the invited person on their bound computer after their login, node and grant were checked: they SHALL be told that the share was revoked, or get one of a fixed list of reason codes. Their World SHALL say a code in its own words and SHALL NOT show text the other World sent.

#### Scenario: Pair-box is stopped

- **WHEN** Dev B, holding `join`, logs in while pair-box isn't running
- **THEN** Dev B's World says that it isn't running, in its own words, until a login works

#### Scenario: Someone else asks

- **WHEN** another person, or Dev B from another computer, makes the same request
- **THEN** they get the one answer every refused caller gets, with no code
