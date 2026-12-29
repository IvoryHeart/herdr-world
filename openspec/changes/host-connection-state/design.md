## One connection state, from World

The service derives a host's connection state once (`hostAuthority` in
`shared/worldFacts.ts`) and publishes it on the connection's `authority` in
`world.snapshot`. Views read it; they never derive it.

| Published | Meaning | Shown as |
| --- | --- | --- |
| `ready` | World can act there | nothing extra |
| `reconnecting` + `retry_at` | World tries again by itself at that time | amber "Reconnecting…", "Next try at 14:05:30." |
| `reconnecting`, no `retry_at` (or already due) | a try is under way | amber "Reconnecting…", "Trying now." |
| `offline-stale` + `reason` | World cannot reach it | red "Can't reach buildbox", the reason |
| `reconnect: true` | Reconnect can try it now | a Reconnect button |

A reason is always the last error, for example "ssh tunnel did not create
local socket(s)". A browser cut off from World derives `unreachedAuthority`:
same states, no Reconnect, because it cannot ask World.

Terminals and agents on a host that is not ready keep their last known
state, marked stale, with their actions off (unchanged). When World
publishes the host again, the notice disappears and the node is actionable;
no view keeps its own copy, so nothing needs a reload.

## The treatment

`web/src/world/HostConnectionNotice.tsx` is the one component. Full form
(profile, agent window):

```
┌──────────────────────────────────────────────────────────────────┐
│ ● Reconnecting…  Next try at 14:05:30. Last error: ssh tunnel     │
│   did not create local socket(s).                  [⟳ Reconnect] │
└──────────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────────┐
│ ● Can't reach buildbox  Permission denied (publickey).            │
│                                                    [⟳ Reconnect] │
└──────────────────────────────────────────────────────────────────┘
```

Compact form (Hosts list, navigator, Town signs, Board cards and peeks,
Town peek and section strip): one line with the next try, the full detail
in the tooltip.

```
 ● Reconnecting… Next try at 14:05:30.   [⟳ Reconnect]
 ● Can't reach buildbox                  [⟳ Reconnect]
```

Amber with a slow pulse while reconnecting (still under reduced motion), red
when down. The button is at least 28 px tall, so it works on a phone, and
says "Reconnecting…" while the request runs. A refused request shows its
error in the notice.

## Where it shows

| Surface | What changes |
| --- | --- |
| Hosts list (top bar Hosts menu, phone Hosts panel) | compact notice under each reconnecting or down runtime |
| Navigator (Spaces) | compact notice under the host row |
| Town building sign and reception | compact notice instead of "Disconnected · Reconnect" |
| Board host zone heading | compact notice instead of "Disconnected · Reconnect" |
| Town section strip (host tab) | offline note plus compact notice |
| Town peek (agent on a down host) | compact notice under the head |
| Board host list | " · last known state" plus compact notice |
| Board peek (stale leaf) | compact notice |
| Profile (Town/Board/Desk/Spaces inspector) | full notice instead of the old warning, also for an item kept from an earlier generation of the connection (its own actions stay off) |
| Agent window (Chat/Terminal/Code) on a stale host | full notice instead of the Chat wait |
| Find (open / here refused) | one sentence: "buildbox is reconnecting. Next try at 14:05:30. Select the host and choose Reconnect to try now." |
| Settings › Connections (SSH profile) | Reconnect for `error`/`reconnecting`; Connect only for `disconnected` |
| Settings › Connections (herdr-core cards) | Reconnect for `error`/`reconnecting` |
| Integrations (runtime row in error) | Reconnect instead of Connect |
| CLI `connections` host list | "next try at <ISO>", the reason, "Run connections reconnect <id> to try it now." |
| CLI `ls --json` | `host_connection: {retry_at, reason, reconnect}` |

Phone and desktop use the same component; nothing is phone-only. Only a
host World still publishes as connected whose last read failed keeps the
plain "Stale · Reconnect" line on Town and the Board.

## Reconnect

Every Reconnect calls `connections.reconnect_host` with the connection id
or host id. The service finds the saved host, starts each of its profiles
at once with a fresh backoff, cancels any pending retry, and rediscovers
the host's runtimes. `herdr-world connections reconnect <id>` calls the
same verb.

## Retry

There is no attempt limit for retryable failures. Backoff: 1 s base, doubling,
30 s cap; each delay is drawn between half the window and the whole window. It resets to the base after the connection has been
up for 30 s. Permanent failures (authentication, host key, invalid remote HOME, unclassified)
stay in `error` until Reconnect, as before.
