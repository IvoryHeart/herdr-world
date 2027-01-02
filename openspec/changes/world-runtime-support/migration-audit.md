# Two-runtime migration audit

Checked against the issue branch baseline on 2 January 2027. This audits every
group in **Debt a third runtime would have to generalise** in
`docs/ARCHITECTURE.md`, plus adjacent consumers found by literal search.
No refactor happens in this design PR. These changes ship with the first new
runtime, with the existing two providers retained as regression consumers.

Inventory: search `"herdr-core"` in `server/src`, `web/src` and `shared`, excluding
`server/src/herdr-core/`, `*.test.*`, `*.browser.*`, `*.fixture.*`, `*.cases.*`,
`*.browserMock.*` and `testing/`: **84 source files** (38 service, 38 browser,
8 shared). This count is a navigation aid, not a removal target. Core-prefixed
helpers and two-manager signatures also encode assumptions without that literal.

Classification: **Label** means harmless identity/display/legacy decoding;
**Ability** means shared code must use the published descriptor, resource or
effective ability, never treat "not core" as Herdr; **Provider** means native
transport, process, topology or protocol rules stay behind the owning provider.
One file can contain all three; preserve native discriminators and stored legacy
values while removing behavioural assumptions from consumers.

| Architecture debt group | Checked code paths (relative to repository root) | Disposition for first provider |
| --- | --- | --- |
| Kind unions, absent-runtime-means-Herdr, core-only snapshot marker | `server/src/world/{runtime-registry,snapshot-types,snapshot-records}.ts`, `server/src/connections/{profiles,hosts}.ts`, `web/src/{types,worldHosts,coreConnections}.ts`, `web/src/world/{runtimeDecode,officeProjectionTypes}.ts`, `shared/{hostGrouping,worldProfiles,apartments,bin}.ts` | **Ability:** registered kind/descriptor data and explicit source identity, not a three-way conditional. **Label:** preserve native kind and old payload/profile decoding. **Provider:** core profile validation/endpoint schema. |
| Registry takes exactly two managers | `server/src/world/runtime-registry.ts`, `server/src/service/world-agents.ts`, `server/src/service/world-commands.ts`, `server/src/connections/profile-service.ts` | **Ability:** register providers, resolve one immutable connection owner for observation and control. **Provider:** manager/lease implementation. Never route an unknown kind to TUI or pick a sibling after failure. |
| Shared service branches (snapshot, bin, answers, assistant, launch) | `server/src/world/{commands,bin,bin-close,bin-close-core,ask-recipient,answer-dispatch,ask-delivery-types,agent-records,agent-resume}.ts`, `server/src/rpc/{bin,world-launch}.ts`, `server/src/assistant/{context,core-context,core-actions,core-send-action,tools}.ts`, `server/src/verbs/rpc.ts` | **Ability:** generic target/recipient/verb admission, close scope and resource reach. **Provider:** core recipient translation, pre-send checks and native keys. **Label:** receipt provenance. Do not copy core's delivery adapter as a default for another source. |
| Separate connection catalogue, core cards | `server/src/rpc/{connections,bridge}.ts`, `web/src/store/catalogue.ts`, `web/src/coreConnections.ts`, `web/src/components/{CoreConnections,ConnectionSwitcher,IntegrationsSettings}.tsx`, `server/src/integrations/{registry,http}.ts`, `web/src/world/runtimeGrouping.settings.tsx` | **Ability:** one published runtime catalogue, support level and connect controls. **Provider:** specific configuration and compatibility details. **Label:** names/icons/search terms; core wording can remain a descriptor label, not an authority gate. |
| Core RPC and Files namespaces | `server/src/rpc/{core,core-watch,core-host}.ts`, `server/src/service/core-files-http.ts`, `shared/coreHostMethods.ts`, `server/src/host-access/` | **Provider:** native watch/hold/keys and existing endpoint compatibility. **Ability:** shared semantic commands and optional screen/conversation/host resources. Keep old core endpoints as provider compatibility; a third runtime does not get an entire copied API/Files tree. |
| Agent window and shared-app state | `web/src/world/{CoreTerminalWatch,CoreTerminalComposer,CoreWorktrees,CoreKillConfirm,CorePin,corePins,coreShared,SpacesCoreTerminal}.tsx` (some helpers use `.ts`), `web/src/components/AgentChat.tsx`, `web/src/coreRecipient.ts`, `server/src/herdr-core/{shared-state,app-layout,delivery}.ts` | **Provider:** terminal stream/seat, native kill details, shared labels/app document, recipient translation. **Ability:** panel selection, screen versus conversation, worktree reach, stop scope and pin ownership. **Label:** explicit core terminal heading. Keep shared `TerminalComposer`/confirmation controls. |
| Town conversation exclusions | `web/src/world/town/useTownStepReads.ts`, `web/src/world/agentQuests.ts` | **Ability:** conversation-read plus exact binding, not kind. The step reader still skips core; `agentQuests.ts` already says both answer the shared desk read. Preserve that progress rather than reintroducing a core exclusion. |
| View-only nodes with core exceptions | `web/src/world/{worldObject,worldInspectorSelection,coreInspector,officeAgent,NeedsYouItem,worldTerminalPresentation,runtimeHooks}.ts*`, `shared/{worldFacts,worldProfiles,needsYou}.ts`, `web/src/components/InspectorPaneMap.tsx` | **Ability:** effective desk abilities, host freshness, optional terminal and verified occupant; remove `CORE_VIEW_ONLY_REASON`/`coreControl` as general permission models. **Provider:** native helper behind declared verbs. **Label:** descriptive runtime tag. Include terminal-free Inspector and Needs you negative controls. |
| Browser method gate, lease and pane-store paths | `web/src/api.ts`, `shared/coreHostMethods.ts`, `web/src/world/{runtimeStore,runtimeDecode,worldTerminalPresentation}.ts` | **Ability:** descriptor-based method/resource admission, common connection/generation authority and World replica projection. **Provider:** native stream framing. Never bypass a lease because a source resembles core, or create a second view-owned desk store. |
| Floating shells and New room | `web/src/world/floatShell.ts`, `server/src/rpc/float.ts`, `server/src/herdr-core/float-shell.ts`, `web/src/components/CreateWorkspaceDialog.tsx`, `web/src/world/{AgentLauncherDialog,agentProfiles}.ts*`, `web/src/world/town/{townMoveActions,townTeamActions,TownUniversityCards}.ts*`, `shared/townSections.ts` | **Ability:** start-shell, start-agent, room create/move/rename and host reach. A terminal-free runtime simply lacks shell/resize. **Provider:** native launch/placement mechanics; no endpoint-check exemption by kind. |
| CLI chooses runtime and core service dependency | `server/src/herdr/{task-summary,spawn-stamp,cli}.ts`, `server/src/world/world-cli-*.ts`, `server/src/cli/{connections,doctor}.ts` | **Ability:** exact caller binding and provider lookup; CLI consumes the same published support/resources as views. **Provider:** native metadata reporting, endpoint and installation diagnostics. **Label:** report source/runtime names. A missing caller cannot fall back to a default runtime. |
| Profile-service writability, migration, startup, replacement | `server/src/connections/{profile-service,core-support,local-discovery,host-discovery,first-run}.ts` | **Ability:** provider registry/connection lifecycle; no two-provider branch or implicit startup. **Provider:** endpoint discovery, versions, platform probes and profile migration. **Label:** old persisted kind remains readable; do not rewrite user's connection IDs. |
| Adjacent apartment/resume, Board, search and usage consumers | `server/src/world/{apartments,apartment-census}.ts`, `server/src/features/apartments/service.ts`, `server/src/storage/apartments.ts`, `server/src/service/usage-analytics.ts`, `web/src/world/apartments/{apartmentsStore,ResidentCard,ResumeAgents}.ts*`, `web/src/world/{worldCommandBox,worldSearch,board/boardModel,bin/WorldBin}.ts*`, `shared/worldPins.ts` | **Ability:** resume, conversation, semantic commands, Board projection, pins and runtime-neutral activity census. **Provider:** core shared-pin read/write and terminal-resume format. **Label:** runtime words in search/receipt/history. Stored two-kind validators need compatibility-conscious extension, not eager data migration. |

The provider directory is intentionally excluded from literal debt counts: core
knowledge belongs there. Test fixtures under `server/src/host-access/testing/`
and `web/src/world/testing/` are legitimate provider examples; extend them with
new-provider and terminal-free cases instead of removing the two-runtime cases.
Likewise `TownRuntimeIcon.tsx` and label-only occurrences in `ResidentCard.tsx`,
`SpacesCoreTerminal.tsx` and `runtimeGrouping.settings.tsx` are harmless labels;
their surrounding action gates, where present, still need the Ability treatment.

## Surfaces to migrate together

| Surface | Published input and write owner | Acceptance consequence |
| --- | --- | --- |
| Connections | World runtime catalogue, descriptor, version, level, freshness; provider owns connection | No third Connections implementation; stopped stays stopped; immutable IDs retained |
| CLI | Same published desks, levels, resources and status; commands resolve exact owner | `connections`, `ls`, `doctor`, summary/spawn claims agree with browser; no default fallback |
| Town | Published desk/name/status/appearance/placement | Watch desk visible; nested outer terminal retains its own controls and an informational link; no local status or room derivation |
| Board | Same desk identity/counts, World pins/layout | Watch card survives reload; terminal-free selection/control has a clear reason |
| Desk | Same desk and occupant, independent resources and effective abilities | Conversation-only and screen-only desks work; no Files without folder |
| Chat | Published conversation binding/Read/Talk, World effects to its owner | Read without send works; exact recipient/question; no guessed agent-read receipt |
| Needs you | Published questions/attention with source and occupant qualification | Exact open question stays answerable on its original qualified seat, once across nested sources; stale answers refused |
| Herdr app | Shared `herdr-app` document, native terminal ownership and labels remain external | World room/name/pin/size changes respect their existing source/version/seat rules; no app copy for a third provider |

Spaces, Inspector, search, assistant commands and saved/resumable agents are
consumers of these same contracts, not alternative routes around them. Model and
consumer coverage for the migration is specified in [conformance](conformance.md).
