# Design

## Decisions

- **One session token per device.** Each sign-in (link, code, password,
  recovery key) gets a fresh signed session token (30-day absolute limit).
  The device record stores only the token's SHA-256 digest, the same digest
  Web Push binds subscriptions to, so signing a device out also ends its
  alerts. A device unused for 14 days is dropped. A token whose digest is not
  listed is refused at once; no per-request rotation, because a rotating
  cookie races between tabs and the absolute and idle limits bound a leak.
  Live sockets (`/ws`, IDE) re-check their token on every message through the
  injected clock, which also refreshes last-seen, and close with 4001 once it
  fails; a 60-second sweep on the injected scheduler drops idle and expired
  devices and closes their sockets.
- **One-time links and codes.** A pairing has a 256-bit link secret (in the
  QR code, sent in the URL fragment so it never reaches logs) and a 6-digit
  code, both stored as digests, both ending at first use or after two
  minutes. Five wrong codes end the digits (the QR stays valid); a new pairing
  ends the last one. Wrong codes count per code, never against the client's
  address, so one person behind a proxy never pauses everyone and a new code
  works at once; tries are rate-limited per client (20 a minute) and globally
  (30 a minute). A browser that is already signed in and reopens a spent
  link (a reload) stays signed in as the same device.
- **Chosen password.** Argon2id (m=19 MiB, t=2) in `sign-in.json`; setting,
  changing or removing it signs out every device, the asking one included,
  and ends any open link or pairing code; the asking browser gets a new
  session cookie in the same response and its sockets close with 4003
  ("renewed") so it reconnects instead of signing out. A credential counter
  fences the slow Argon2id check: a password sign-in admitted only if the
  counter did not move during its check. Passwords are 15–1024 characters with
  at least 6 different (NIST SP 800-63B length over composition). The generated token
  still signs in as a recovery key; a password set in the service
  configuration keeps priority and disables the Settings choice.
- **Credential change.** Changing the configured password or token rotates the
  session signing key as before; the store records which key it belongs to
  and drops every device when they differ.
- **Earlier sessions.** Cookies issued before the first listed device are
  adopted once as "Earlier sign-in" so an upgrade signs nobody out. Adoption
  ends after "Sign out all others", a password change, or 31 days.
- **Request protection.** Every sign-in and device change, password sign-in
  included, passes World's Origin/Host admission and refuses
  `sec-fetch-site: cross-site` before any try is counted. Browser requests
  (any `Origin` or `Sec-Fetch-Site`) must also send the
  `x-herdr-world-sign-in: 1` header (a cross-site form cannot send it, and a
  cross-site script needs a preflight World never grants); link, code and
  device actions require it always, while a header-less script may still sign
  in with the password.
  Cookies stay HttpOnly, SameSite=Lax and Secure under HTTPS.
- **Network switch.** Offered only when World listens on loopback and no host
  is configured. When on, World adds one listener per non-loopback IPv4
  address on the same port with the same admission and authentication; the
  service configuration still decides for a configured host. The switch is a
  World setting: `world.snapshot` publishes `network_access` (`offered`, `on`),
  Settings changes it with a `world.command` (`networkAccess`) that the ledger
  records, and history undo refuses it so only a signed-in browser opens World
  to the network. It persists in `sign-in.json`.
- **Audit.** Added, signed out and refused sign-ins are recorded (at most 200
  entries; repeated refusals from one client within ten minutes are counted
  in one entry so a burst cannot rewrite the file).

## Store (for decision)

Proposed: `sign-in.json` in the data folder, written atomically with mode
`0600`, at most 512 KiB (64 devices, 256 retired earlier sessions, 200 audit
entries). It keeps a downgraded World working (an older World ignores it) and
holds only digests and the Argon2id hash. Alternative: a `sign_in_devices`
table in `world.sqlite`; it would share World's migrations but make the
credential state part of the database other tools read.

## Risks / Trade-offs

A stolen session cookie works until it is signed out, idles 14 days or reaches
30 days. Passkeys are out of scope. The network switch exposes World to the
local network; the warning says so and authentication still applies.
