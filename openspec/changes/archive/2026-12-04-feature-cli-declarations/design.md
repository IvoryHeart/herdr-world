## Decisions

Feature `cli.ts` modules export typed declaration arrays through `cli.gen.ts`.
Client commands retain their own parsers, output and exit codes. Explicit anchors
preserve help, completion and endpoint ordering; collisions and unresolved anchors fail.
The CLI index is separate from server registration, avoiding eager service creation.

Endpoint handlers receive the admitted actor, parameters, a typed lazy API getter
and the request's recheck. Verb declarations still belong to the feature registry;
the slot grants no policy bypass. API lookup rechecks admission, and handlers pass
the same recheck to feature APIs before new effects. Startup and stop order stay intact.

## Evidence

Pre-change help/inventory snapshots, generated-index source-free compilation,
router stream/exit checks and admission/revocation controls cover the finite wiring
rules. Existing policy consumers remain authoritative; CI runs the full verification
gate. No runtime or storage state machine changes require a new Quint model.

## Migrated owners and Town slot

Memory and usage own their CLI declarations next to their verbs, including parsing,
help, local demo/fixture handling, human output and endpoint error translation.
The optional `agent` adapters reuse the established World transport/receipt path;
other commands can implement the ordinary `CliCommand.run` directly. Client run
adapters import that shared runner on invocation, avoiding generated-index cycles.
The root no longer passes feature-specific Memory or usage CLI dependencies.
Usage's CLI verb moves with exactly its existing schema and policy.

The `town` web slot receives the same World and aggregate objects as TownView.
It occupies the original figure position before TownCanvas (setup panel, then greeting figure), renders
by order then id, and adds no DOM wrapper, clock, frame work or state replica.
The Town Master figure and greeting panel now live under `features/town-master`;
the small synchronous figure entry avoids importing the panel's help/routing graph
from the generated index. The greeting host in Board/Desk retains the shared state.

The synthetic fixture adds register/CLI/mount modules in a temporary source tree,
checks that only the three generated indexes change outside those feature folders,
then exercises composed API/CLI dispatch, Town rendering and source-free CLI
compilation. The real Town host also toggles and unmounts in every browser build
path. Existing Town goldens and frame budgets remain the visual/performance checks;
no screenshot or threshold is regenerated to accommodate this refactor.

The existing local runtime setup panel is also mounted in the same Town slot,
ordered before the greeting figure exactly as before. Its readiness/error gate
uses the unfiltered aggregate World object; no setup state or installation policy
changes. Its mount imports only the setup panel, keeping the connection switcher
and routing outside the generated-index dependency path. The existing `herdr-setup-preview.html?preview&state=missing` fixture
provides synthetic setup interaction without installing anything.
