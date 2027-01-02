## Why
Locked desktop credentials must not cause repeated password prompts from browser tooling, SSH subscriptions or the GitHub source.

## What Changes
- Centralize keyring-safe Chrome flags at every maintained process launch.
- Back off authentication failures with jitter to five minutes, preserving automatic recovery and explicit retries.
- Retain existing published GitHub failure guidance while delaying further credential reads.

## Capabilities
### New Capabilities
None.
### Modified Capabilities
- `runtime-federation`: authentication retry pacing and cancellation.
- `world-surfaces/work-sources`: GitHub authentication retry pacing.

## Impact
Browser tooling, subscription scheduler, GitHub source refresh admission, focused tests and contributor guidance. No persisted fields or new view state.
