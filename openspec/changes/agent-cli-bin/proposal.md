## Why

Agents cannot retire a finished agent through World's CLI. Closing runtime tabs directly bypasses World's history and Town's bus journey.

## What Changes

- Add `agent bin` and `agent unbin` with multiple pane targets, per-agent results and explicit safeguards.
- Route web and CLI holding through the same qualified World command, with history.
- Publish the existing bin holding and bus state in `world.snapshot` for every view and CLI.

## Capabilities

### Modified Capabilities

- `world-model`: reversible bin commands and shared published holding.

## Impact

CLI parsing and service dispatch, World command admission/history, existing bin admission and browser replica. The existing in-memory bin, durable close intents and Apartments retirement remain the sources of record; no new store or dependencies.
