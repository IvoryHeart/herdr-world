## ADDED Requirements

### Requirement: Agent window Back returns to Chat

An agent window showing an inner view other than Chat SHALL return to Chat on
Back before Back closes the window.

#### Scenario: Back from an inner view returns to Chat

- **WHEN** an agent window whose agent has Chat shows Terminal, Changes, Files
  or Commits
- **THEN** the start of its bar SHALL show one **Back to chat** control in place
  of the window's Back, the window SHALL keep a Close control, and choosing
  **Back to chat**, the browser's Back on a desktop or the phone's Back SHALL
  show Chat in that window without closing it or leaving the view

#### Scenario: Back to chat in a narrow bar

- **WHEN** an agent window on an inner view is too narrow for its views beside
  **Back to chat**
- **THEN** **Back to chat** SHALL be an icon-only ‹ with the accessible name and
  tooltip "Back to chat" at every width, the views SHALL first drop their
  labels and then move into the bar's view menu to make room for it, and the window's Close, minimize, maximize
  and ⋯ SHALL stay where the bar without it puts them
- **WHEN** even with its views in the view menu the bar has no room for ‹
- **THEN** **Back to chat** SHALL be the first item of the window's ⋯ menu and
  the window SHALL keep its Close

#### Scenario: Back from Chat closes the window

- **WHEN** an agent window shows Chat and the user presses the browser's Back on
  a desktop or the phone's Back
- **THEN** World SHALL close the window (on a desktop the newest shown window
  first; a phone closes its windows as one screen) and SHALL keep the current
  view; agents and terminal sessions SHALL keep running

#### Scenario: One mechanism for every inner view

- **WHEN** any inner view of an agent window is shown
- **THEN** its Back SHALL use the same shared system Back stack as the other
  inner views and World's other Back layers, so menus and Composer above it
  still close first
