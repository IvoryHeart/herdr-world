# Design

## Context

`build-pages.ts` copies static pages, renders Features, Tutorial and Help, then
versions local assets. Only the film currently declares a CSP. See proposal.md
for motivation.

## Goals / Non-Goals

Count aggregate public site usage. Do not add World state, application telemetry,
unique-visitor/session tracking, a new dependency or an account provisioning flow.

## Decisions

- Choose hosted GoatCounter: open source, lightweight, supports cookie-free page
  and event counts without operating another server. Self-hosted alternatives
  add infrastructure outside this mandate.
- Use a small same-origin client against GoatCounter's `/count` endpoint, rather
  than its stock client (which reads local storage and includes query/screen
  data). Send `ns=true` for every request, as its JavaScript API does for
  `no_session`. Use credential-free, no-referrer, no-cache fetches with keepalive
  for outbound clicks. No external executable script or fallback pixel is loaded.
- Embed each page's build-derived path, never its live URL or document title.
  Reduce referrers to HTTP(S) hosts. Event names come from a fixed allowlist.
- Validate the configured GoatCounter subdomain. Add only its exact `/count`
  URL to existing `connect-src`; leave all other CSP directives unchanged.
- Apply once after all HTML is generated, before asset versioning, so all pages
  share the policy. Without a code, omit the script and its built asset entirely.
- Document owner account configuration: disable Sessions, individual hits and
  optional browser/system/location/language/screen collection. Keep only pages,
  events and referrers. No analytics secrets belong in the repository.

## Risks / Trade-offs

- Hosted collection sees network metadata in transit → GoatCounter does not
  store raw IP/User-Agent; owner disables optional derived metrics. Requests
  omit credentials and all session counting is explicitly disabled.
- DNT, blockers and network failures undercount → counts are directional totals,
  never unique visitors or download completions. Do not delay navigation.
- Third-party endpoint compatibility → use the documented pixel parameters and
  stock client's session-disable flag; cover the outbound contract in tests.

## Migration Plan

Merge with analytics disabled. Owner creates/configures the account, sets the
Pages repository variable and dispatches deployment. Removing the variable and
deploying again removes the counter entirely. No data migration or budget raise.
