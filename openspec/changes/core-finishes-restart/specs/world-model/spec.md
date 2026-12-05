## MODIFIED Requirements

### Requirement: One reception order and one finished set

The service SHALL publish when each blocked agent started waiting and one set
of finished, unreviewed agents, oldest finish first. Where the agent's runtime
reports no activity time, the agent waits from the first service read that
showed it blocked. Town and Board SHALL rank reception by this order and show
this set, and the CLI SHALL list the same ordered queue and mark these agents;
no view SHALL keep its own waiting times or record of who finished.

#### Scenario: Two browsers and a reload
- **WHEN** two agents block one after the other and a third finishes its turn
- **THEN** every browser, a reloaded one and the CLI show the same queue order and the same finished agent

#### Scenario: Which agents are finished
- **WHEN** an agent on a live host is reported done by its runtime, or is idle after a turn World saw end
- **THEN** World publishes it finished until its current stop is marked reviewed or it works again

#### Scenario: A finish is reviewed
- **WHEN** Desk marks the finished agent's current stop reviewed
- **THEN** World republishes and every view and the CLI show the agent quiet

#### Scenario: A herdr-core finish is reviewed
- **WHEN** a herdr-core agent, which has no Desk stop, finishes and is marked reviewed by the stop World published with it
- **THEN** World accepts the mark only for that occupant at that connection generation, not busy since, while the host is ready at that generation now, and every view and the CLI show the agent quiet; a stop from an earlier finish, an offline host or a changed generation is refused, and a report shown for an earlier finish marks nothing

#### Scenario: A herdr-core agent waits
- **WHEN** a herdr-core agent blocks and a browser opens later or reloads
- **THEN** it shows the waiting time World published, not its own clock

#### Scenario: A World restart keeps herdr-core agents' state
- **WHEN** World restarts, or a herdr-core host reconnects at a new connection generation, while a herdr-core agent is finished and not reviewed, or waiting
- **THEN** once a read at the new generation shows the same program and session in that terminal, every view and the CLI show it finished or waiting from the same time as before; until then, and for another program in the terminal, World publishes nothing from the earlier turn
- **AND** the program is the same when its core, address, process, command line and template are, even though the restarted service numbers its observation of terminals afresh and other terminals came and went
- **AND** a turn that ended between two reads, which herdr-core reports done and a restarted service first sees idle, stays finished from the read that first showed it done
- **AND** World keeps at most 256 such turns per connection, dropping the least recently changed first, and deletes a turn once it is reviewed or settles
