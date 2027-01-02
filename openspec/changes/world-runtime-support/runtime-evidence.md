# Public runtime evidence

Inspected 2 January 2027. These are documentation findings and proposed mappings,
not live certification or implemented World support. No Rex binary was installed
or run. **Unconfirmed** means the inspected public pages do not establish the
required guarantee; it is not a claim that the product lacks it. Version numbers
from World's `UPSTREAM.md` describe existing compatibility, not these moving
public pages. An adapter must verify its chosen source version before admission.

## Sources

- **H1**: Herdr [overview](https://github.com/herdrdev/herdr),
  [session restore](https://herdr.dev/tui/docs/session-state/),
  [Socket API](https://herdr.dev/tui/docs/socket-api/) and
  [CLI](https://herdr.dev/tui/docs/cli-reference/).
- **C1**: herdr-core [overview](https://github.com/herdrdev/herdr-core),
  [API and events](https://github.com/herdrdev/herdr-core/blob/master/schema/README.md),
  [generated method schema](https://github.com/herdrdev/herdr-core/blob/master/schema/hc.openrpc.json).
- **T1**: tmux [manual](https://man.openbsd.org/tmux.1), especially DESCRIPTION,
  COMMANDS, FORMATS and CONTROL MODE. Documented terminal persistence does not
  establish an agent conversation or status-reporting integration.
- **R1**: Rex [overview](https://www.superlogical.com/rex/docs/),
  [CLI taxonomy](https://www.superlogical.com/rex/docs/automate/cli.md),
  [API discovery](https://www.superlogical.com/rex/docs/automate/server-api.md),
  [method reference](https://www.superlogical.com/rex/docs/reference/api),
  [events](https://www.superlogical.com/rex/docs/reference/events.md),
  [remote access](https://www.superlogical.com/rex/docs/linux/remote-access) and
  [OSC 7501](https://www.superlogical.com/rex/docs/build/program-status.md).
- **L1**: LangGraph's deployed server, now documented as LangSmith Agent Server:
  [server](https://docs.langchain.com/langsmith/agent-server),
  [threads](https://docs.langchain.com/langsmith/use-threads),
  [streaming](https://docs.langchain.com/langsmith/streaming),
  [human review](https://docs.langchain.com/langsmith/add-human-in-the-loop) and
  [API reference](https://docs.langchain.com/langsmith/server-api-ref).

## Eight Watch needs, filled in for every candidate

The provider can add bounds, polling and fallback labels, but cannot invent
source identity, occupant continuity or source completeness. Unknown status is
valid; unconfirmed restart/identity safety must be resolved before admission.

| Need | Herdr (H1) | herdr-core (C1) | tmux (T1) |
| --- | --- | --- | --- |
| 1. Kind, version, abilities | TUI; version/schema and supported methods; World currently compatible with 0.9.5/protocol 22. Per-desk ability descriptor is future work. | Core; protocol generation 1, `rpc.discover`/schema. World compatibility 0.1.22. Per-desk ability descriptor is future work. | tmux `-V`, command/control interface. Version-specific command abilities need adapter declaration. |
| 2. Instance and restart | Named session/sockets; layout restores after restart. Durable boot identity from public pages unconfirmed; World's generation/lease fence is required. | Selected session/endpoint; reconnect/mirror reset. Public durable instance/boot token unconfirmed; retain World's generation and conservative resnapshot. | Socket selects server; PID/start identity needs host verification. Native IDs can recur after server restart; socket path/PID alone cannot prove continuity. |
| 3. Bounded complete list | Workspace/tab/pane/agent lists. Public pagination/completeness guarantee unconfirmed; World imposes bounds and marks truncation. | `terminal.list`, subscription snapshot. Native bounded pagination unconfirmed; World admission must mark limits/incomplete. | `list-sessions`, `list-windows`, `list-panes -a` with formats. Native pagination unconfirmed; cap bytes/rows and mark truncation; linked windows need deduplication. |
| 4. Stable desk and room | Stable `terminal_id` is distinct from movable pane address. Workspaces own rooms; restart continuity needs evidence. | Native terminal ID is the desk resource. No native room entity; shared app document provides rooms when present, else World placement. | Pane `%id` stable during server lifetime, session `$id` and window `@id`; indexes/names are not IDs. Session membership maps rooms, linked windows can have several placements. |
| 5. Separate occupant | Agent view/state/session reports distinct from terminal; exact harness conversation when reported. No continuity inferred from pane address. | Foreground/program evidence distinct from terminal, session facts via registry readers. Native exact conversation ID is not guaranteed. | Pane process/PID and command are available, not an agent/session identity. Registry reporter must supply exact conversation/occupant evidence, otherwise unconfirmed. |
| 6. State or unknown | Native semantic `working`, `blocked`, `idle`, plus reported completion/unknown; preserve native authority. | OSC 7501 stored as reported, otherwise no status → unknown. | No standard agent state. OSC 7501 retention/export unconfirmed; initial state unknown unless a proven reporter supplies it. |
| 7. Events or safe rate | Event subscription, revisions and lost-event repair; World's re-list fence applies. | Ordered events, heartbeat, missed snapshot; World's bounded mirror/recovery applies. | Control-mode notifications and hooks; adapter must prove subscription gaps/re-list or declare safe bounded polling. |
| 8. Label | Source workspace/tab/pane labels, then published World name rules. | Terminal title/name labels; World fallback and shared app names. | Session/window names and pane title; publish bounded fallback without deriving state from title. |

| Need | Rex (R1; licence-gated) | LangGraph Server (L1; paper test only) |
| --- | --- | --- |
| 1. Kind, version, abilities | `server.version`, API revision/minimum revision and dynamic method schemas. World descriptor and supported-release validation unconfirmed. | Agent Server HTTP API/OpenAPI describes threads/runs. Deployed version/feature handshake and exact supported schema unconfirmed without a real server. |
| 2. Instance and restart | Server address identifies endpoint; session/block IDs documented never reused. Durable server instance/boot identity unconfirmed; session view revision is not a boot ID. | Deployment endpoint scopes thread IDs. Stable deployment identity and restart/reset token unconfirmed; a URL is not sufficient evidence. |
| 3. Bounded complete list | `session.list`, `session.view`, `session.list_blocks` (includes detached blocks). Public pagination/size caps unconfirmed; adapter must bound and expose truncation. | Thread search documents `limit`/pagination/filter scope. Authorisation-scoped completeness, byte bounds and restart-consistent enumeration need real deployment verification. |
| 4. Stable desk and room | Block is terminal desk resource; session/window are structure, with stable IDs and labels. Never use window index. | Persisted `thread_id` is desk; no terminal/window or native World room. World owns room placement. A run ID is activity, not another desk. |
| 5. Separate occupant | `terminal.process_changed` supplies generation, foreground and ancestors. Exact harness conversation ID and race-safe control binding unconfirmed. | Thread/current assistant configuration identifies occupant; run/interrupt IDs qualify current work/question. Persistence of occupant binding across assistant changes unconfirmed. |
| 6. State or unknown | OSC 7501 status-change/removal events; no report means unknown. Source record must match occupant. | Thread statuses idle/busy/interrupted/error and run lifecycle; exact open interrupts carry question evidence. No terminal status parsing. |
| 7. Events or safe rate | `rex events --json`, session revisions and terminal status/process events. Replay/gap guarantee unconfirmed; safe re-list required. | Run/thread streaming and webhooks; complete all-thread change feed/replay guarantee unconfirmed. Bounded safe polling policy needs deployment rate limits. |
| 8. Label | Session/window/block labels, with bounded World fallback. | Thread metadata permits a configured label/fallback from exact thread ID; universal native human title unconfirmed. |

## Four levels, filled in for every candidate

"Documented" describes a source primitive. It does not advertise an implemented
World ability or prove safe recipient qualification. Herdr and core currently
have broad controls, but no four-level publication yet. The others are planned.

| Candidate | Watch | Read | Talk | Drive |
| --- | --- | --- | --- | --- |
| Herdr | Current World topology; eight-need target adds explicit descriptors/completeness. | Screen API/streams; registry transcript readers supply conversations when exactly linked. | Native prompt/input and registry conversation paths; exact-question answers and interrupt already have World fences. Per-desk support varies. | Native spawn/close/input/size and structure methods; provider preserves Herdr ownership. |
| herdr-core | Current terminal mirror, with shared app rooms or fallback. | `terminal.read`/attach; registry transcripts, not a universal native conversation API. | `terminal.send`/keys, with World occupant/session checks; answers require exact World question. Sent is not consumed. | `terminal.run`/kill/attach/input/size. App-document moves/renames depend on the versioned owner; not implied by generic Drive. |
| tmux | Candidate after occupant/restart and bounded admission proven; state may stay unknown. | `capture-pane` and control output document screen reads. Conversation read only via registry/exact ID. | `send-keys` is typing, not semantic send/answer. Semantic message, exact question and safe interrupt binding unconfirmed. | New/kill pane, keys, resize, move and rename primitives documented; generation/occupant and native size-rule conformance still required. |
| Rex | Candidate only after licence resolved and eight needs proven. | Capture/terminal `format` documented; generic harness conversation access unconfirmed. | Text/key primitives exist; semantic message/answer/agent-read guarantee unconfirmed. Interrupt ability needs exact-recipient proof. | CLI/API document create/close, send/keys, layout/resize and labels; each needs World fencing/ownership tests. No Rex code authorised now. |
| LangGraph Server | Candidate when real persisted agent threads can be listed; not arbitrary workflow jobs. | Thread state/history and streamed messages; screen absent. Conversation projection is graph-schema-dependent. | Run input/resume/interrupt primitives; answer needs exact open interrupt. Message consumed/read receipt unconfirmed. | Start/cancel run primitives; thread/run lifecycle is not stop-server. Live terminal type/resize absent; move/rename native support unconfirmed and World placement separate. |

Rex's remote docs explicitly describe SSH, Unix sockets/named pipes and network
listeners. SSH can autostart a personal server unless disabled remotely; therefore
public SSH support does not yet establish an existing-only World transport. Core's
CLI can autostart too; World already uses its own existing-only endpoint path.
tmux's connection commands must similarly disable implicit start, target the exact
socket and refuse a missing server. None of this authorises installation or execution.

## Harness-hosted sources used in the status paper test

Codex [App Server](https://developers.openai.com/codex/app-server/) documents
thread IDs, paginated listing, runtime status, turns, approvals and interrupts.
A persisted/resumable hosted thread is a candidate desk. A process launched by
World on discovery is not. Restart identity and disconnected-work lifetime need
confirmation for the selected deployment before Watch admission.

Pi [RPC](https://github.com/badlogic/pi-mono/blob/main/packages/coding-agent/docs/rpc.md)
documents long-lived control, `get_state` session identity, messages, prompt
acceptance and completion events. A separately running host must enumerate and
retain/resume those sessions without World owning the RPC child lifetime; raw
stdin/stdout RPC alone does not establish a discoverable background runtime.
Its blocking dialogs and session lifecycle provide the second concrete structured
status mapping in the design, even though hosted enumeration remains unconfirmed.

These examples are not the set of supported harnesses. Adapters use
`shared/harnessRegistry.ts` and the readers in `server/src/agent/chat-harnesses.ts`;
every registered harness keeps its own abilities or an explicit unsupported reason.
