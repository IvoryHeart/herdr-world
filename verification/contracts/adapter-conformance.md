# Q44: Adapter conformance (P3)

## Requirements and properties

The [current adapter contract](../../openspec/specs/world-adapters/spec.md) requires
instance-qualified native IDs; absence only from a complete listing; conservative
continuity on resets and reuse; rereads after event disorder or loss; counted unknown
data; declared verbs and limits; retirement fences; and zero disabled acquisition.
The synthetic source must never be enableable by production composition.

Allowed: a partial list retains an absent row; an unknown field is dropped; a reset
reports the previous capture ended; no witness means unconfirmed; an event dirties
an observation and the next clean read restores confirmation. Forbidden: joining
IDs by an ambiguous separator, interpreting partial absence as deletion, applying
event payloads, dispatching an unknown verb, publishing a late owner's response,
or retaining unlimited rows through repeated partial listings.

## Evidence and limits

The shared assertions in `server/src/adapters/testing/conformance.ts` exercise the
real `AdapterSession` with both adapter definitions. Fixtures translate native
Herdr lists and optional agent failure; unknown kinds and malformed pages are
explicit fault injection after translation. The deterministic synthetic source
has opaque IDs, no terminal, partial multi-page listings, resets, revisions and
payload-free invalidations. Direct tests cover paging consistency, resource
refusal, retained-state bounds and typed dispatch. A delete/recreate regression
failed for both adapters before observation-local lifetime tokens were added.

`registry.test.ts` bundles the actual release entrypoint and rejects the synthetic
registration and implementation. It also checks a frozen production registry and
data-only descriptors. `herdr.live.test.ts` supplies opt-in evidence against one
disposable named Herdr session, including verified pane witnesses and refusal of
terminal writes. `snapshot.test.ts` retains production cache, projection and
retired-lease behavior after factoring its raw reads into the Herdr adapter.

The runtime operation seam adds direct translation and consumer evidence in
`herdr-runtime.test.ts` and `runtime-consumers.test.ts`: named reads preserve native
parameters and replies; deadlines, pre-send hooks and cancellation reach the same
client; session reports translate identity without replaying uncertain writes;
terminal dispatch keeps the viewer and captured currency guard. A runtime with no
raw client exercises actual snapshot, Desk screen and terminal-setting consumers.
The retained native-traffic fixtures exercise existing consumer ownership and
refusal assertions through the TUI provider. This is a transport refactor, with no
new ordering, authority or recovery transitions, so the maintained runtime,
qualified-operation and observation models keep their existing scope. It proves
neither core protocol compatibility nor the still TUI-only callback areas listed
in the runtime-adapter guide.

P3 explicitly selects direct external-source evidence rather than a finite model.
This boundary neither implements durable World binding policy nor proves source
truth, cross-source claim conflict resolution, legacy mutation actor policy, or
World subscription delivery. The last has a spec-required named pending test;
no v2 consumer migration is authorized by these results. Tombstones have an
entity-count horizon; older captures conservatively become unconfirmed.
Independent implementation review and CI remain required.

## Commands

```sh
bun run test server/src/adapters/ server/src/world/snapshot.test.ts
HERDR_WORLD_LIVE_ADAPTERS=1 bun run test server/src/adapters/herdr.live.test.ts
bun run test scripts/verification-coverage.test.ts
```


## tmux Read conformance (#2045)

The common conformance now also runs `tmuxAdapter` with its own native-shape
fixture. The real reader has one active command, a bounded queue, 2048 panes,
2 MiB per read, control notifications and injected two-second repair/fallback.
Native capture never attaches a viewer or changes size. OSC format fixtures
exercise reported state; tmux 3.4 itself supplies unknown.

`source-matching.test.ts` exhausts 128 combinations of exact conversation ID,
namespace, same host, freshness, native client PID, strong process record and
unique owner. A separate negative proves that an actual outer harness is not a
tmux-client witness. `world-cross-view.test.ts` consumes the resulting plain
terminal/link and one agent in two replicas and view projections. This pure
publication predicate has no independent scheduling state: that finite decision
space plus the existing generation/read fences is the selected exhaustive
alternative to another model. Screen-before/after identity checks and native
transport evidence remain necessary. No typing, sends, questions or lifecycle
abilities are advertised by tmux.
