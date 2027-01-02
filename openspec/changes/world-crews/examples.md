# Three crews, the same eight words

These are acceptance fixtures to implement later, not running crews. All use the
same Groups roster, Work detail, Records, waits and source/authority indicators
on CLI, palette, Town, Board, Desk, phone, Spaces and Herdr app. None enables
automatic starts. The owner supplies live bindings and grants separately.

## A maker and a checker: small login fixes

This minimal definition keeps #2041's original optional speaker:

```yaml
format: crew/1
name: login-fixes
purpose: Fixes small bugs, each one checked.
members:
  maker:   { does: Fixes one bug at a time. }
  checker: { does: Tries to break the fix. }
duties: { make: maker, check: checker, speak: maker }
work: { item: one bug, done: The bug no longer happens. }
```

| Word | This crew |
| --- | --- |
| Crew | login-fixes, one bug at a time; maker speaks |
| Member | Two distinct owner-bound agents, on any supported harness/runtime |
| Work | A local bug description/done-test, or only a source link if a tracker owns it |
| Duty | Maker owes a fix to checker; checker owes a verdict to maker/owner; maker speaks; no lead means lateness goes to owner |
| Run | Maker's first attempt and a distinct check attempt; retrying makes another Run |
| Record | Comment, result link and checker's pass on the exact work/result version |
| Rule | Result wakes owed checker; failed verdict wakes owed maker; a changed version waits for a new pass |
| Mandate | Owner grants one active make attempt, at most two tries per duty and no merge/payment; checking stays required |

Try later: take the make place from two clients; only one succeeds. Submit a
result, then a checker pass, then change the result version. Every surface must
show the old pass as history and require a new one. Neither wake launches anyone.

## Two researchers with an editor: a community garden guide

```yaml
format: crew/1
name: garden-guide
purpose: Compare growing advice and prepare a clear community garden guide.
members:
  soil-researcher: { does: Finds evidence about soil preparation., level: standard }
  water-researcher: { does: Finds evidence about watering., level: standard }
  editor: { does: Checks the evidence and edits the guide., level: strong }
duties:
  make: [soil-researcher, water-researcher]
  check: editor
  lead: editor
work:
  item: A short community garden guide
  done: Each recommendation has a checked source and the guide answers the brief.
  route: assign
  parallel: 2
rules:
  - id: evidence-ready
    on: result
    wake: [editor]
    wait:
      - { kind: result, role: soil-researcher }
      - { kind: result, role: water-researcher }
```

| Word | This crew |
| --- | --- |
| Crew | garden-guide, shared research with editor leading and no speaker |
| Member | Two researchers and an editor; owner chooses eligible profile bindings by level |
| Work | A World-owned guide brief, done-test, two research parts and a parent dependency; no software project |
| Duty | Each researcher owes sourced findings to editor; editor owes a check on their exact versions and leads; no speak Duty |
| Run | Two make attempts may run concurrently; editor's check is a separate Run |
| Record | Source/file links, findings links, questions, edits and verdicts; no copies of source documents |
| Rule | Editor waits for both current findings; lateness wakes editor; direct researcher contact adds a Record with no speaker wake |
| Mandate | Owner permits two active research attempts and no purchases; no automatic starts; source retrieval only within granted abilities |

The editor can assemble the guide, but cannot pass its own new text. Represent
that edit as a new make version with editor as maker; the owner must bind another
eligible checker, or explicitly waive checking for this small work. A source
going stale changes the published wait to unknown on every surface. No special
research workflow field is needed.

Try later: create this definition without adding `speak`; it must validate and
start under the explicit owner grant. The manager (owner or authorized editor)
opens the same log and Records on desktop, phone and CLI to see both researchers'
progress; reading sends nothing. Contact the soil researcher directly: it adds a
permitted contact Record and reaches that member without a speaker notification,
fallback or error. Who speaks shows None. With login-fixes, reading its log still
sends nothing; explicitly contacting the crew defaults to maker, and contacting
checker directly notifies maker only through the permitted linked Record.

Restart acceptance: keep garden-guide active with one held research Run and a
committed unsent wake, and explicitly pause login-fixes. Restart on the same
verified installation. Garden-guide continues from the same grant, holder, Run,
attempt and wake occurrence after reconciliation without owner resume;
login-fixes stays paused. An uncertain receipt blocks only dependent actions.
Copy the fixture database or whole data folder to another physical location:
crews and wakes there stay paused until explicit owner activation. All identity
evidence is synthetic/injected; no owner file editing or live runtime is needed.

## An outside crew, shown read-only: exhibit captions

The integration at `https://crews.example.org` reports crew ID `exhibit-captions`,
its speaker, two members, one work link, a current make duty and a run. It offers
read-only observation and no checkable liveness or verdict identity. There is no
imported local runnable definition or second set of World-owned duties/runs.

| Word | This crew |
| --- | --- |
| Crew | Source-owned exhibit-captions, attached to one World Crew-kind Group |
| Member | Reported writer and curator, plus an optional nested crew reference; private membership stays private |
| Work | Link to the source's caption brief; title/text/state are read from source, never copied into crew_work |
| Duty | Source reports writer owes captions to curator; omitted deadline/check duty stays unknown |
| Run | Source run reference; liveness unknown, not dead; no World retry or replacement |
| Record | Source message/result/verdict links; no inferred independent pass from an unattributed verdict |
| Rule | Source-reported waits remain source evidence; World derives unknown where inputs are missing; no runtime wake is supported |
| Mandate | Source mandate is unknown; local owner authorizes read-only connection, which grants no execution or spend |

Try later: open the same detail used for login-fixes, including on phone. Make,
check, send, start, retry and rule edits are unavailable with a read-only reason.
Disconnecting the source preserves stale display and unknown waits without
creating local duties. Talking to its speaker also remains unsupported until a
separately supported contact capability exists.

## World Crew is the first shipped template of this model

#2007 maps directly: Crew is a project crew (or the World-wide crew); Members
are the FirstMate, makers/checkers and nested project crews; Work is local briefs
or tracker links; Duties are make/check/lead/speak; Runs are their attempts;
Records are discussions and result/question links; Rules wake owed members;
Mandate is the owner's external grant. The FirstMate fills lead and speak for a
project; Town master fills those duties for the World-wide crew. These names
belong in that template's role descriptions, not core kinds, privileged agents
or a second loop model. Profile products/harnesses stay outside the definition.
