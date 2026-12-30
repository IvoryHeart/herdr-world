## Why

Signing in to World meant copying a long generated token or setting an
environment variable, and a phone needed the token typed or a tokenized URL
moved by hand. There was no way to see which devices were signed in or to sign
one out (#1895).

## What Changes

- `herdr-world open` (no arguments) opens this computer's browser signed in
  through a one-time link; with no screen it prints World's address and a
  6-digit code. The standalone installer ends with it.
- **Add a device** in Settings and `herdr-world pair` show a QR code and a
  6-digit code: one use, two minutes, five wrong codes, rate-limited per
  client and globally.
- A password chosen in Settings (Argon2id) becomes the normal password; the
  generated token stays only as a recovery key and is no longer printed by
  service installation.
- **Devices** in Settings lists every signed-in device (name, added, last
  seen) with sign out one or all others, plus recent sign-in history.
- **Let devices on my network connect**, next to Add a device, opens extra
  listeners on this computer's network addresses for a hand-started World
  that listens only on loopback.
- The sign-in page offers the code first and says how to get one.

## Capabilities

### Modified Capabilities

- `bridge-access`: one-time sign-in, pairing, device sessions, chosen
  password, network switch and request protection for sign-in actions.
- `distribution-boundaries`: managed-service installation prints sign-in
  commands and the recovery-key file instead of the token.

## Impact

- New owner-only store `sign-in.json` in the data folder (device digests,
  password hash, network switch, audit), listed in
  `server/src/storage/catalog.ts`; the owner decides between it and a
  `world.sqlite` table (see design).
- `/api/login/link`, `/api/login/code`, `/api/sign-in/*` and the CLI route
  `/api/sign-in/cli`; `herdr-world open` and `herdr-world pair`.
- Sign-in state is a credential surface, not a World fact: it is served by the
  authenticated sign-in API, never published in `world.snapshot`, so agent
  commands cannot read device lists or change the password.
