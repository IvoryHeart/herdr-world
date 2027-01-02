# Cookie-free public site counts

## Why

The public site has no way to tell which pages are read or which sites refer
readers. The owner approved aggregate, cookie-free counting for the public site.

## What Changes

- Opt the Pages build into GoatCounter using `SITE_ANALYTICS_CODE`.
- Count pages, referring hosts, install-copy clicks and release/download clicks
  without storage, visitor identifiers or cross-site tracking; honour Do Not Track.
- Publish a privacy note and document owner setup and dashboard access.
- Keep World itself analytics-free and preserve site CSP and asset limits.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `distribution-boundaries`: optional privacy-preserving public site counting.

## Impact

Only the Pages builder, public site, deployment workflow, focused tests and site
operator guidance change. No World runtime, storage or dependency changes.
