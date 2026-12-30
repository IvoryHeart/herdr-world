## Context

World's own settings live in `settings.json` and change through World
setting commands (`server/src/world/setting-commands.ts`); the optional daily
price download (#1890) is the nearest precedent for an outbound request that
is off by default. Install channels are told apart by the executable's path,
as the updater already does (`server/src/http/update.ts`,
`server/src/herdr/upgrade.ts`).

## Decisions

- **What is sent, exactly.** One JSON object, nothing else:
  `{"schema":1,"version":"0.4.2","os":"linux","arch":"x64","channel":"npm","days_active":3}`.
  `os` and `arch` are the runtime's platform and processor names; `channel`
  is one of `homebrew`, `npm`, `plugin`, `installer`, `binary`, `source`;
  `days_active` is 1–7. The path used to tell the channel is never sent. The
  request carries no cookies, credentials or identifier; like any web request
  it comes from your network address, which the suggested collector does not
  keep.
- **When.** Only while the choice is "on", the environment does not force it
  off and an address is configured. The first ping goes within an hour of
  saying yes (random delay); later ones at least 24 hours after the previous
  attempt plus up to an hour of random delay, so Worlds do not all ping at
  once. The attempt time is saved before the request, so a crash or restart
  never sends twice in a day. A failure (no answer in 10 s, any error or
  status) is not retried until the next day and is not shown as an error.
  If the attempt time cannot be saved (a full or read-only disk), nothing is
  sent and the next try is a day later, so a failing disk is never retried in
  a loop.
- **Days active.** While the ping is on, World notes each UTC day it runs
  (the last seven, in `custom.world_usage_ping` beside the attempt time).
  Before a yes it notes nothing; the preview counts today.
- **Consent.** `ui.usagePing` is `on`, `off` or `later`; absent means never
  asked. World derives whether to ask: never asked, or "later" chosen before
  World last started. So "Ask later" hides the card until World restarts
  (an update or a reboot). Every browser shows the one published answer, and
  any choice goes through `world.command` with a history entry.
- **Off switch.** `HERDR_WORLD_USAGE_PING=off` (also `0`, `false`, `no`)
  forces it off whatever the setting says and stops asking; Settings says it
  is turned off by the install.
- **Where.** `HERDR_WORLD_USAGE_PING_URL`: HTTPS, or HTTP to a loopback
  address; no credentials, query or fragment. An invalid address counts as
  none. With none, nothing is ever sent, and the card says so.
- **One status for every view.** World publishes `usage_ping`: the choice,
  whether it is on, whether to ask, whether the install forces it off,
  whether an address is set and which, the exact payload a ping would carry
  now, and the last attempt time. The card and the Privacy page only show it.

## Risks

- A collector's operator sees network addresses. The notice says so; the
  suggested collector keeps only daily totals.
- Asking before any collector exists: the card says nothing is sent until
  one is set, so a yes today is a yes to the notice shown.
