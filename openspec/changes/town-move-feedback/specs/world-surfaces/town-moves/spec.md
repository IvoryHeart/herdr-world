## ADDED Requirements

### Requirement: Town says how a move is going

Town SHALL say that a desk or agent is moving, and where to, from the drop until
the move ends, and SHALL then say where it moved, that it did not move and why,
or that its place is unknown. Town SHALL NOT ignore a drop without saying why.

#### Scenario: A slow move

- **WHEN** a desk move takes longer than an ordinary note is shown
- **THEN** the note "Moving <desk> to <room>…" stays until the move ends, and the result follows it

#### Scenario: Drop while another move runs

- **WHEN** the user drops a desk or agent while another move of this view is still running
- **THEN** Town sends nothing and says which desk or agent is still moving

### Requirement: Town shows a moved desk in its new room

After a desk moves to another room, Town SHALL draw it in that room even when the
room is folded, SHALL bring it into view at the current zoom when it is out of
view, and SHALL mark it for a moment. Town SHALL NOT move the camera while the
user holds the town, and calm motion SHALL mark the desk without a pulse.

#### Scenario: Move into a crowded room

- **WHEN** the user moves a desk into a room with more tables than Town draws
- **THEN** the room stays folded, the desk takes the place of one of its drawn tables, and Town brings it into view and marks it
