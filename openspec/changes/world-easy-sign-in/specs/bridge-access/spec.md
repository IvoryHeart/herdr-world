## ADDED Requirements

### Requirement: One-time sign-in links and pairing codes

World SHALL sign a browser in through a one-time link or a 6-digit pairing
code, from `herdr-world open`, `herdr-world pair` or **Add a device** in
Settings. Links and codes SHALL be stored only as digests, SHALL work once and
SHALL end after two minutes. Five wrong codes SHALL end a pairing's code;
wrong codes SHALL be throttled per client and globally.

#### Scenario: One click on this computer

- **WHEN** a person runs `herdr-world open` on the World computer with a screen
- **THEN** the browser opens World signed in, and the link no longer signs in
  another browser; with no screen, World's address and a 6-digit code are
  printed instead

#### Scenario: Pairing a phone

- **WHEN** a signed-in device shows Add a device and a phone scans the QR code
  or types the 6-digit code within two minutes
- **THEN** the phone is signed in as its own device and the pairing ends

#### Scenario: Signed-out sign-in page

- **WHEN** a signed-out browser opens World
- **THEN** the sign-in page offers the code and says to use Add a device on a
  signed-in device or `herdr-world pair` on the World computer

#### Scenario: Guessing a code

- **WHEN** a client sends five wrong codes, or wrong codes arrive in a burst
  from many clients
- **THEN** that pairing's code stops working, the client waits out a cooldown,
  and a global limit refuses further tries without changing other sign-ins

#### Scenario: Expired or reused link

- **WHEN** a link or code is used after two minutes or a second time
- **THEN** World refuses it and records the refusal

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
- **THEN** that device's next request is refused and its notifications end,
  and the person's own device stays signed in

#### Scenario: Credential change

- **WHEN** the configured password or generated token changes
- **THEN** every listed device is signed out

#### Scenario: Upgrade with earlier sessions

- **WHEN** a browser signed in before device records existed uses World
- **THEN** it is listed as an earlier sign-in once, and stays signed out after
  it is signed out

### Requirement: Chosen password

When World uses a generated token, a person SHALL be able to choose a password
of 8–1024 characters in Settings. World SHALL store only its Argon2id hash in
the owner-only sign-in store. Choosing, changing or removing it SHALL sign out
every other device. The generated token SHALL remain a recovery key. A password
from the service configuration SHALL take priority and disable the choice.

#### Scenario: Choosing a password

- **WHEN** a person chooses a password in Settings
- **THEN** it signs in on the sign-in page, other devices are signed out, and
  the recovery key still signs in

### Requirement: Network switch for a loopback World

When World listens only on loopback and no host is configured, Settings SHALL
offer **Let devices on my network connect** next to Add a device with a
one-line warning. Turning it on SHALL add listeners on this computer's network
addresses with the same admission and authentication; turning it off SHALL
close them. The switch SHALL persist across restarts.

#### Scenario: Pairing a phone on the network

- **WHEN** the switch is on and a person shows Add a device
- **THEN** the QR code and address use a network address the phone can reach

### Requirement: Protected sign-in actions

Every sign-in and device action (link, code, password sign-in, pairing,
signing out, password and network changes) SHALL require a World-specific
request header and SHALL refuse requests marked cross-site, in addition to
Origin and Host admission. Session cookies SHALL be HttpOnly and SameSite and
SHALL be Secure under HTTPS. Device actions SHALL require a signed-in browser.

#### Scenario: Cross-site request

- **WHEN** another site submits a form or script request to a sign-in or
  device action
- **THEN** World refuses it without spending a code try or changing a device
