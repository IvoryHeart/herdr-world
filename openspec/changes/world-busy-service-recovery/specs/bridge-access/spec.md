## ADDED Requirements

### Requirement: A busy service is not a lost connection

A page SHALL treat a heartbeat answer that is late on an open socket as a busy
service, not a lost one. It SHALL keep its socket, its reads in flight and what
it shows, and SHALL say that World is busy until the answer arrives. It SHALL
reconnect only after a longer silence than one late answer, or when the socket
is no longer open. A resume after the page was frozen SHALL keep its short
probe deadline.

#### Scenario: One heartbeat answer is late

- **WHEN** the service answers one `bridge.ping` later than the heartbeat
  timeout but within the reconnect grace, on an open socket
- **THEN** the page stays on the same socket, shows that World is busy, loses
  no shown state, and clears the note when the answer arrives

#### Scenario: The socket stays silent or closes

- **WHEN** no answer arrives within the reconnect grace, or the socket is no
  longer open
- **THEN** the page closes the socket with a heartbeat reason and reconnects

### Requirement: Reconnect without blanking

A reconnecting page SHALL keep the World, Desk records and Chat conversation it
shows until the new reads land, marking kept records as unverified where the
view already does. Pages SHALL spread their reconnects so that several pages
reconnecting together do not request their catch-up reads in the same moment.

#### Scenario: Several pages reconnect after a service restart

- **WHEN** several pages lose their socket at the same time
- **THEN** each waits its own delay before reconnecting, and each keeps what it
  shows until its own new reads complete

### Requirement: Page socket logs

The service SHALL log each page socket's open with its client id, and its
close with the client id, close code and reason, at info level. It SHALL log
once at info when Herdr stops reporting an agent session for a pane that had
one.

#### Scenario: A page reconnects after a heartbeat timeout

- **WHEN** a page closes its socket because of a heartbeat timeout and
  reconnects
- **THEN** the service log shows the close with its code and reason, then a new
  open
