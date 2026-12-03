# Questions for the owner

Q1–Q14 are answered in the PR review. Their answers are recorded below. Q14 and
Q15–Q20 are open. Each open question has a suggested answer, and the design
follows the suggestion until you decide otherwise.

## Answered

**Q1. Agent URI form.** *Answer:* `agent://<connection-id>/<name>` if connection
IDs are unique, otherwise `agent://w-<id>.world.internal/a-<id>`. Connection IDs
are labels you pick (`mac`, `local`), unique only inside one World, and two
synced Worlds would both have a `local`. So the design uses
`agent://w-<id>.world.internal/a-<id>` (design section 1).

**Q2. Old Pod addresses.** *Answer:* yes. They are rewritten on save when they
resolve uniquely and read for one release.

**Q3. World node ID.** *Answer:* yes. Each World has a permanent `w-` ID.

**Q4. Parent of owner-started remote agents.** *Answer:* yes. The parent is
World's line terminal, and the agent outlives it and is kept.

**Q5. Agent-started children.** *Answer:* yes. The native parent is the calling
agent, and the child ends with it.

**Q6. Linking hosts.** *Answer:* when a connection is added to World, World runs
`hc machine add` itself (design section 2.3). One route stays.

**Q7. Who may start where.** *Answer:* yes, as suggested.

**Q8. New data on the remote computer.** *Superseded* by the data decision:
step 1 stores nothing new on the remote computer. The hc `out`/`in` documents
are dropped. Entries wait only in the memory of the agent's own command (design
section 4).

**Q9. Projects with several git remotes.** *Answer:* yes. Use `origin`, or the
only remote, and ask otherwise.

**Q10. hc versions.** *Answer:* yes. Detect by capability, show versions against
a tested range, never refuse a capable release. The range is now
`>=0.1.23 <0.2`, because the line relies on 0.1.23's behaviour.

**Q11. Answers with attachments to remote agents.** *Answer:* include them. They
go with `terminal.put` next to the agent's terminal, and the answer names them
(design section 4).

**Q12. Upstream asks for hc.** *Answer:* yes. File U1–U3, plus U4 (document the
reverse-reach rule), which is new.

**Q13. hw on the remote computer.** *Answer:* yes. The `herdr-world` CLI is
needed there, but not a running World. Without it, the agent can only report to
its parent.

## Open

**Q14. Lessons for the draft.** Section 11 of the design now lists nine. Which do
you want written up as draft text, and should World's `.internal` profile become
the draft's example for private deployments?
*Suggested: 1, 2, 3, 7 and 9 first.* They are the ones World's line and sync
depend on.

**Q15. The ledger as the sync log.** In step 2, should every replicated write
become a history entry with an origin node, a sequence, a hybrid clock and a
signature, kept until every paired World has it?
*Suggested: yes.* No new table is needed. History becomes complete, and it is
the only log. Compacting it is your choice, never automatic.

**Q16. Secrets under sync.** Should Vault secrets (Jira token and the like) copy
to your other Worlds?
*Suggested: no by default, with "on all my Worlds" per secret.* A copied secret
is harder to revoke, and most secrets belong to one computer.

**Q17. Pairing.** Offer **Pair with <World>** in the Add connection dialog when
the other computer runs a World, as the one confirmation, with SSH from one side
enough?
*Suggested: yes.*

**Q18. Connections under sync.** Copy connection profiles to other Worlds as
read-only records of the World that owns them?
*Suggested: yes.* An SSH alias means something only on its own computer.

**Q19. Same fact changed on two Worlds at once.** The later change wins, and
history shows the replaced value with **Restore**. OK, rather than asking you
each time?
*Suggested: yes.* That keeps friction out of everyday work, and nothing is lost.

**Q20. How long a remote command holds an unacknowledged report.** Step 1 keeps
it only in memory. Up to one hour, then it is dropped with a message on the
agent's screen?
*Suggested: one hour.* Longer holds keep a process alive, and a restart loses
the report anyway.
