## ADDED Requirements

### Requirement: Qualified CLI desk placement
agent move TARGET DESTINATION and pane move TARGET DESTINATION SHALL move the target's whole desk through World's placement command on both runtimes, with its queue, history, source check and captured connection generation.

#### Scenario: Move a plain terminal desk
- **WHEN** pane move names a desk with no agent and a room on its own runtime
- **THEN** the same native move runs without restarting its terminals and JSON returns the new qualified desk address

#### Scenario: Refuse unsafe placement
- **WHEN** its desk changed, host reconnected, destination belongs to another computer or runtime, or its last desk leaves without --allow-close-room
- **THEN** World refuses with a readable reason before mutation
- **AND** the refusal for a room's last desk names --allow-close-room on both runtimes
- **AND** an unknown outcome is reported unknown without automatic retry
