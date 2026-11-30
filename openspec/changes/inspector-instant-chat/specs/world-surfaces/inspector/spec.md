## ADDED Requirements

### Requirement: Immediate Inspector presentation

World SHALL paint an admitted agent window from its published observation without waiting for runtime focus or session reads, targeting about 150 ms from activation. Background focus SHALL retain the captured connection and generation and update the same window. A failure SHALL be visible inside that window.

#### Scenario: Focus queue is busy on desktop or phone

- **WHEN** an agent is opened while its runtime focus queue or session read is pending
- **THEN** its named window paints before those operations complete and remains usable

#### Scenario: Background focus fails or is superseded

- **WHEN** focus fails after presentation
- **THEN** the originating window shows the failure; closing it, selecting another pane or retiring its generation prevents a late result from changing another window

### Requirement: Discoverable pane selection for every runtime

Every Inspector tab with multiple observed panes or terminals SHALL show a labelled pane selector on desktop and phone. It SHALL use the published qualified tab membership, including core terminals placed together in one tab. Missing split geometry SHALL NOT hide the selector or invent runtime geometry; observed TUI geometry MAY enhance it.

#### Scenario: Vertical TUI split has no admitted layout yet

- **WHEN** a tab contains two vertically split panes and the layout read is absent or pending
- **THEN** both panes remain selectable and the selected pane updates the same Inspector

#### Scenario: Core terminals share one tab

- **WHEN** a core tab contains multiple terminals
- **THEN** its selector lists them and selection retains the tab window, connection and runtime generation
