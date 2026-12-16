# Questions for the owner

All questions are answered in the PR review. The answers are recorded below,
and the design follows them.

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

**Q14. Lessons for the draft.** *Answer:* "Lets first implement it before even
getting lessons for the draft, we don't know what could evolve out of
implementation." Section 11 stays a list. No draft text is written until World
implements this design.

**Q15. The ledger as the sync log.** *Answer:* yes. In step 2, every replicated
write becomes a history entry with an origin node, a sequence, a hybrid clock
and a signature (design section 9.3).

**Q16. Secrets under sync.** *Answer:* "no." Vault secrets stay on the computer
that holds them and never copy to other Worlds. A per-secret option is not part
of this design and can come back as its own question.

**Q17. Pairing.** *Answer:* yes. **Pair with <World>** in the Add connection
dialog is the one confirmation, with SSH from one side enough (design section
9.6).

**Q18. Connections under sync.** *Answer:* yes. Connection profiles copy to
other Worlds as read-only records of the World that owns them (design section
9.1).

**Q19. Same fact changed on two Worlds at once.** *Answer:* yes. The later
change wins, and history shows the replaced value with **Restore** (design
section 9.4).

**Q20. How long a remote command holds an unacknowledged report.** *Answer:*
"one hour for now, make it configurable." The hold is one hour by default and is
the shared setting `line.holdSeconds`, from 5 minutes to 24 hours, with a
catalog entry (design section 4).
