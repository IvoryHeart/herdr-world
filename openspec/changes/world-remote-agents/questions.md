# Questions for the owner

Each has a suggested answer. The design follows the suggestion until you decide
otherwise.

**Q1. Agent URI form.** Use `agent://w-<id>.world.internal/a-<id>`: the home
World's node as a private `.internal` authority and the World agent ID as the
path?
*Suggested: yes.* It follows draft -04's grammar and survives renames and moves
inside a World.

**Q2. Old Pod addresses.** Rewrite `agent://<connection-id>/<name>` to the new
form when a Pod is saved, and keep reading the old form for one release?
*Suggested: yes.* Members that don't resolve uniquely stay as they are and show
as away.

**Q3. World node ID.** Give each World a permanent `w-` ID, stored once,
separate from its display name and data folder?
*Suggested: yes.* A copied data folder keeps the ID. Starting fresh makes a new
one.

**Q4. Parent of owner-started remote agents.** World's line terminal on the
Linux core, with the agent outliving it and kept?
*Suggested: yes.* The agent survives World restarts. hc shows it as World's
child.

**Q5. Agent-started children.** The native parent is the calling agent, and the
child ends when its parent ends (hc's default)?
*Suggested: yes, with `--outlive` later if needed.* This matches hc's skill:
helpers are cleaned up with their lead.

**Q6. Linking hosts.** When Linux's hc isn't linked to the Mac's core, should
World refuse and tell you the `hc machine add` command, or run `machine.add`
itself with the saved SSH alias?
*Suggested: refuse in v1.* Adding machines is security-sensitive. Also: use only
the relay route, with no second route through World's direct Mac connection?
*Suggested: one route.*

**Q7. Who may start where.** You can start anywhere. Verified agents can start
on their own computer, and on another computer only where **Agents may start
agents here** is on (off by default). Remote agents can't start agents through
World in v1.
*Suggested: yes.*

**Q8. New data on the remote computer.** Two small hc documents per launched
agent on the agent's computer (`out`: up to 32 entries or 64 KiB, `in`: the same
bound), deleted when the agent's record ends. This is new persisted data outside
World's data folder, and it needs your approval.
*Suggested: approve.* No new table in `world.sqlite`. Projects and launches are
entities and facts there.

**Q9. Projects with several git remotes.** Use `origin`, or the only remote if
there's one. With several and no origin, ask which. A fork with a different
remote is a different project.
*Suggested: yes.*

**Q10. hc versions.** Detect by capability (protocol generation 1 plus the API
parameters used), show versions against a tested range (`>=0.1.22 <0.2`), and
never refuse a release that has the capabilities. This is the existing
"no pins" rule.
*Suggested: yes.* The daily smoke adds a two-core case so drift shows up early.

**Q11. Answers with attachments to remote agents.** Refuse in v1 and say why?
*Suggested: yes.* Remote file transfer has its own security rules. It can come
later through `terminal.put_*` (0.1.23).

**Q12. Upstream asks for hc.** File U1 (stamped sender for plain programs), U2
(machine line events) and U3 (`parent` with `on`) on herdr-core's tracker?
*Suggested: yes, all three.* None blocks v1.

**Q13. hw on the remote computer.** Remote agents need the `herdr-world` CLI on
their computer to ask and report, but not a running World. If it is missing,
World still starts the agent and warns "this agent can't ask World; it can only
report to its parent". OK?
*Suggested: yes.* World never installs anything remotely.

**Q14. Lessons for the draft.** Section 10 of the design lists eight. Which do
you want written up as draft text, and should World's `.internal` profile become
the draft's example for private deployments?
*Suggested: 1, 2, 3 and 5 first.*
