## ADDED Requirements

### Requirement: One-time sign-in links and pairing codes

World SHALL sign a browser in through a one-time link or a 6-digit pairing
code, from `herdr-world open`, `herdr-world pair` or **Add a device** in
Settings. Links and codes SHALL be stored only as digests, SHALL work once and
SHALL end after two minutes. Five wrong codes SHALL end a pairing's code,
never the client's address; tries SHALL be throttled per client and globally.

#### Scenario: One click on this computer

- **WHEN** a person runs `herdr-world open` on the World computer with a screen
- **THEN** the browser opens World signed in, and the link no longer signs in
  another browser; with no screen, World's address and a 6-digit code are
  printed instead, and over SSH also the `ssh -L` line that forwards World's
  port to the device the person signs in from


#### Scenario: Pairing a phone

- **WHEN** a signed-in device shows Add a device and a phone scans the QR code
  or types the 6-digit code within two minutes
- **THEN** the phone is signed in as its own device and the pairing ends

#### Scenario: Signed-out sign-in page

- **WHEN** a signed-out browser opens World
- **THEN** the sign-in page offers the code and says to use Add a device on a
  signed-in device or `herdr-world pair` on the World computer; on the World
  computer it also shows the full path to `herdr-world` for a terminal that
  does not find it, and where a password is asked it names
  `herdr-world auth show --reveal` for the recovery key

#### Scenario: Guessing a code

- **WHEN** a client sends five wrong codes, or wrong codes arrive in a burst
  from many clients
- **THEN** that pairing's code stops working and the page says so, naming a
  new code, `herdr-world open` on the World computer and the QR code; a new
  code from the same address works at once, and a global limit refuses
  further tries without changing other sign-ins

#### Scenario: Link pasted into an open sign-in page

- **WHEN** a person pastes a one-time link into a sign-in tab that is already
  open, so only the part after `#` changes
- **THEN** the page takes the link out of the address and signs in with it

#### Scenario: Starting World answers late

- **WHEN** `herdr-world open` or `herdr-world pair` runs while World is still
  starting
- **THEN** it says "Starting World…" and keeps trying for up to 30 seconds
  before it reports that World isn't running
- **AND** the 30 seconds count from its first request and include request
  time: a World that accepts connections without answering is given up on at
  30 seconds, with "Starting World…" said within the first few seconds

#### Scenario: Expired or reused link

- **WHEN** a link or code is used after two minutes or a second time
- **THEN** World refuses it and records the refusal

### Requirement: Links and codes with a PIN and at start

A World with a configured PIN SHALL still accept links and codes; its sign-in
page SHALL ask for the PIN first, with the code and password one tap away.
Starting World with `--open` SHALL open a one-time link, never a URL carrying
the generated token.

#### Scenario: A World with a PIN

- **WHEN** `HERDR_WORLD_PIN` is set and a person uses `herdr-world open`, a QR
  code or a 6-digit code
- **THEN** the browser is signed in as with no PIN, and the sign-in page also
  accepts the PIN

#### Scenario: Opening the browser at start

- **WHEN** World starts with `--open`
- **THEN** the browser opens a one-time link that signs it in once, and the
  generated token appears in no address

### Requirement: Signed-in device list

World SHALL keep one record per signed-in device holding only a digest of that
device's new random session token, its name, when it was added and when it was
last seen, in an owner-only store listed in the storage catalog. A device
SHALL be signed out after 14 idle days or 30 days, from Settings (one device or
all others), or when the login credential changes, effective on its next
request. Added, signed-out and refused sign-ins SHALL be recorded in a bounded
history.

#### Scenario: Signing out another device

- **WHEN** a person signs out a device in Settings
- **THEN** that device's next request is refused, its open connections close
  and its notifications end, and the person's own device stays signed in

#### Scenario: Credential change

- **WHEN** the configured password or generated token changes
- **THEN** every listed device is signed out

#### Scenario: Temporary session key

- **WHEN** World starts with a different session key, for example a stand-in
  while the keychain is locked, and later starts with the earlier key again
- **THEN** devices of the earlier key cannot sign in meanwhile but are kept,
  paused, and sign in again once their key returns; paused devices still
  expire, at most four earlier keys are kept, and signing every device out or
  changing the password drops them

#### Scenario: Upgrade with earlier sessions

- **WHEN** a browser signed in before device records existed uses World
- **THEN** it is listed as an earlier sign-in once, and stays signed out after
  it is signed out

### Requirement: Open connections follow the device list

An open live connection (World's socket or an IDE socket) SHALL be checked
against its device's limits and the device list on each message, using World's
injected clock, and SHALL close once its device is signed out or expired.
World SHALL also sweep expired devices at least once a minute.

#### Scenario: Expiry on an open connection

- **WHEN** a device's live connection stays open past 30 days, or past 14 days
  without use
- **THEN** its next message is refused and the connection closes as signed out

### Requirement: Chosen password

When World uses a generated token, a person SHALL be able to choose a password
of 15–1024 characters with at least 6 different characters in Settings. World
SHALL store only its Argon2id hash in the owner-only sign-in store. The
generated token SHALL remain a recovery key. A password from the service
configuration SHALL take priority and disable the choice.

#### Scenario: Choosing a password

- **WHEN** a person chooses a password in Settings
- **THEN** it signs in on the sign-in page, every device is signed out, the
  person's own browser continues on a new session, and the recovery key still
  signs in; Devices and password stays open and confirms it, and the Save
  button's hint says beforehand that every other device will be signed out

### Requirement: A password change signs every device out

Choosing, changing or removing the chosen password SHALL sign out every
device, the one making the change included, and SHALL end any open sign-in
link or pairing code. The device making the change SHALL receive a new session
in the same response. A sign-in whose password check started before the
change SHALL be refused.

#### Scenario: Password changed during a sign-in

- **WHEN** a password sign-in is being checked while the password is changed or
  removed
- **THEN** that sign-in is refused and adds no device

### Requirement: Network switch for a loopback World

When World listens only on loopback and no host is configured, Settings SHALL
offer **Let devices on my network connect** next to Add a device with a
one-line warning. Turning it on SHALL add listeners on this computer's network
addresses with the same admission and authentication; turning it off SHALL
close them. The switch SHALL persist across restarts.

#### Scenario: Pairing a phone on the network

- **WHEN** the switch is on and a person shows Add a device
- **THEN** the QR code and address use a network address the phone can reach

### Requirement: Network switch guidance

Turning the switch off from a page reached over the network SHALL first warn
that this disconnects that device. With a host configured, `herdr-world pair`
SHALL say that the host setting decides who can connect and how to change it.

#### Scenario: Turning it off from a phone

- **WHEN** a person on a phone turns the switch off
- **THEN** World asks first and changes nothing until the person confirms
- **AND** once confirmed, that page shows the switch off and no code while it
  is disconnected

#### Scenario: Pairing with a configured host

- **WHEN** World was started with a loopback host and `herdr-world pair` finds
  no address another device can reach
- **THEN** it names the host setting and how to start World for the network

### Requirement: The network switch is a World setting

The switch's state SHALL be published in the World snapshot and SHALL change
only through a World command from a signed-in browser, recorded in World's
history; history undo SHALL NOT change it.

#### Scenario: Two browsers

- **WHEN** one signed-in browser turns the switch on
- **THEN** every other browser shows it on from the same World revision, and
  the history records the change

### Requirement: Protected sign-in actions

Every sign-in and device action (link, code, password sign-in, pairing,
signing out, password and network changes) SHALL pass World's Origin and Host
admission, SHALL refuse requests marked cross-site and, from a browser, SHALL
require a World-specific request header. A script without browser headers MAY
still sign in with the password. Session cookies SHALL be HttpOnly and
SameSite and SHALL be Secure under HTTPS. Device actions SHALL require a
signed-in browser.

#### Scenario: Cross-site request

- **WHEN** another site submits a form or script request to a sign-in or
  device action
- **THEN** World refuses it without spending a code or password try, signing
  a browser in, or changing a device

### Requirement: Secure cookies behind an HTTPS proxy

With an `https://` public origin, session cookies for requests under that
origin's host SHALL be Secure, also when World itself listens on plain HTTP.

#### Scenario: Tailscale Serve in front of World

- **WHEN** World runs with `--public-origin https://world.example` behind a
  proxy and a browser signs in through it
- **THEN** its session cookie is Secure, and loopback requests keep working
  without it
