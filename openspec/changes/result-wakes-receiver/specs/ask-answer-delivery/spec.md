## ADDED Requirements

### Requirement: Results retain who is owed them

`result` SHALL accept optional `--to AGENT`. World SHALL store one `owed` field with receiver identity, whether named or resolved from the sender's existing started-by stamp, and received time. The sender SHALL NOT owe itself. Without either receiver the result SHALL retain today's behavior. Only locally verified callers MAY name receivers; refusal SHALL explain unavailable verification.

#### Scenario: Named and inherited receivers
- **WHEN** a verified agent reports a result with a receiver or a started-by stamp
- **THEN** World stores the receiver agent identity and decision with that result
- **AND** it refuses self-receivers and named receivers from unverified computers

#### Scenario: No receiver
- **WHEN** neither a named receiver nor started-by evidence exists
- **THEN** World stores the result without scheduling a wake

### Requirement: New results coalesce into a checked wake

World SHALL create a `wake` kind in the existing outbox, identified by receiver and batch, with at most one waiting batch per receiver. New results SHALL join a waiting batch. The wake line SHALL contain only a World-authored count and `herdr-world result ls --owed`, never sender text. World SHALL start, pick and judge no work.

#### Scenario: Three workers finish
- **WHEN** three results arrive while their receiver's wake is waiting
- **THEN** one wake announces the unread results and the receiver can retrieve all three

#### Scenario: Malicious result text
- **WHEN** a result contains instructions or impersonates the owner
- **THEN** none of that content occurs in terminal input

### Requirement: Wake delivery retains original agent authority

Immediately before submission World SHALL check original agent, connection, generation, session and current program through the existing adapters. It SHALL wait while busy or someone is typing, SHALL NOT fall back, and SHALL expose unsupported delivery, lost receivers and uncertain delivery in the published Needs you set with a reason. Support and limitations SHALL follow every supported harness and both runtimes.

#### Scenario: Adapter support and published counts
+- **WHEN** a result wake is delivered or displayed
+- **THEN** herdr-core SHALL use native idle/draft admission; Herdr TUI SHALL use Needs you until its adapter can safely preserve typed drafts
+- **AND** World SHALL derive and publish the Needs you result count with the entries

#### Scenario: Receiver disappears after native delivery
+- **WHEN** an unread result's wake has a native receipt and its receiver then leaves or becomes unverified
+- **THEN** World SHALL publish the retained result in Needs you with that receiver reason while preserving the wake's actual delivered receipt
+- **AND** no new wake is created by that change

#### Scenario: Admission and replacement
- **WHEN** the receiver is busy or input is occupied
- **THEN** the wake waits without interrupting work
- **WHEN** its agent is replaced, closed, offline or cannot be safely verified
- **THEN** World retains the results and publishes the delivery reason in Needs you without input to another agent

### Requirement: Wake recovery and receipt are durable

Wake states SHALL distinguish pending, claimed, dispatching, delivered, refused, uncertain and cancelled. World SHALL persist dispatching before input. Restart after possible submission SHALL produce uncertainty and SHALL NOT automatically resend it. Verified `result ls --owed` SHALL mark only returned results received. Receiving results SHALL create no wake. Unreceived owed results SHALL never be evicted for the existing 1,000-result limit.

#### Scenario: Restart and read
- **WHEN** World restarts after results arrive and before receipt
- **THEN** no result is lost and a possible wake is not sent twice
- **WHEN** the original verified receiver reads owed results
- **THEN** those results are received and no news creates no wake

#### Scenario: Retention pressure
- **WHEN** more than 1,000 records exist and some results are owed and unread
- **THEN** only eligible received or unaddressed results can be removed to make room
