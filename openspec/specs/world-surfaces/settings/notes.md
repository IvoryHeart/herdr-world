# Settings notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file.

**Surfaces:**

- Menu → Settings is the common settings home; Find or act uses the same registry/search.
- Deep links ?setting=<entry/category> open one row/category and remove the parameter.
- Help opens Settings Help and offers current-screen Try controls on desktop and phone.
- TUI/core settings route to their real owner; unavailable command capabilities show reasons.
- Quiet working agents lives under Town & views (search "quiet"); its
  browser-local threshold and Town drawing are documented in [Town notes](../town/notes.md).

**Code:**

- `web/src/world/board/board.settings.tsx`
- `web/src/world/board/useBoardAppearance.ts`
- `web/src/world/board/boardPulses.ts`
- `web/src/world/town/town.settings.tsx`
- `web/src/world/officePreferences.ts`
- `web/src/browserStorage.ts`
- `web/src/world/town/townQuietWork.ts`
- `web/src/world/town/townLensStore.ts`
- `web/src/settings/`
- `web/src/features/appearance/appearance.settings.tsx` (discovered through the feature index)
- `web/src/help/`
- `web/src/settings/registry.ts`
- `web/src/settings/search.ts`
- `web/src/settings/SettingsHome.tsx`
- `web/src/components/CommandCombobox.tsx`
- `web/src/help/helpEntry.ts`
- `web/src/settings/publicLinks.ts` (repository and Discord invite links, one place)
- `web/src/settings/ShortMenu.tsx` (the Menu's groups)
- `web/src/components/menuReach.ts` (Menu from a window bar or Zen's controls while the topbar is parked)
- `web/src/world/windows/WindowControls.tsx`, `web/src/world/WorldViewPicker.tsx` (their Menu buttons)

**Tests:**

- `web/src/world/BoardView.quick.browser.test.ts`
- `web/src/settings/settings.dom.test.ts`
- `web/src/commandBoxKey.dom.test.ts`
- `web/src/settings/ShortMenu.test.tsx`
- `web/src/world/windows/WindowControls.test.ts`, `web/src/world/WorldViewPicker.test.tsx` (Menu in Zen)
- `scripts/check-knowledge-map-links.test.ts`

**Pitfalls:**

- Register feature settings in their module rather than adding a second dialog.
- Duplicate IDs fail immediately; command entries retain command-box admission and lifecycle.
- Retired ?settings= must be consumed without changing preferences.
- Help pictures are refreshed on main; this split changes no help declaration.
- CLI configuration remains feature-specific, not a second Settings registry.

## Usage reference

## Settings

**Menu** holds what you do every day; **Settings** holds everything else, with
one search. Paths in this file such as **Settings → Theme** name a row you can
also find by typing its name.

- **Menu** groups its rows by what people do, in the same order on desktop
  and phone (`web/src/settings/ShortMenu.tsx`): **Upgrade** first (only when
  one is offered); **Agents and rooms**: **Find or act**, **Agent profiles**;
  **Views**: **Zen mode** (where Zen changes something), **Focus**,
  **Chimes**; **Integrations and Settings**: **Settings**, **Integrations**
  (Settings at its Integrations page), **Add a device** and **Log out** (only
  when World asks for a password); **Help and community**: **Help** (Settings at its Help tab),
  **Tell us on Discord** (the community invite, which search finds too) and
  **Tell us in Discussions** (Show and tell), each in a new tab.
- **Menu in Zen** (#1998): Zen, and a phone's agent window, park the topbar.
  The agent window's bar then shows a **Menu** button (left of **⋯**; on a
  compact phone or narrow bar it is the **⋯ → Menu** item instead, so Back to
  chat stays on the bar), Zen's
  desktop view row a **Menu** button after **?**, and the phone's Zen corner
  menu a **Menu** item; each opens the Menu with the topbar slid in
  (`web/src/components/menuReach.ts`, `WindowControls.tsx` `appMenu`,
  `web/src/world/WorldViewPicker.tsx`, `web/src/styles/layout/topbar.css`).
- **Menu → Settings** lists every setting and command under **All** and nine
  tabs: Appearance, Town & views, Notifications & sounds, Agents, Keyboard,
  Integrations, This World, Commands and Help. Each row names where it applies
  (this browser, all browsers, one connection) and, for a control that also
  lives on a view, where (Town's sun button under **ALL**). Arrow keys move
  between tabs; Tab stays inside Settings.
- Most rows change in place. **Open** shows a page inside Settings (**Read
  replies aloud**, **World name**, **Worktree command**, **Terminal
  transport**, **Integrations**, **Herdr and connection details**), where Back
  or Escape returns to the list, or opens a dialog (**Layout**, **Terminal
  colours and font**, **Keyboard shortcuts**, **Phone terminal keys**,
  **Automatic branch updates**) that returns to Settings at its row when
  closed. **Agent profiles** and **Chimes and who plays them** open their own
  windows.
- **Board surface**, **Board status pulses** and **Town lenses** change in place
  from Settings or Cmd+K and update an open view immediately, in the same tab.
  Their view controls share the same values; these choices stay in this browser.
  **Board status colours** opens Board's colours dialog; **Hosts and connections**
  opens **Manage connections**. The one **Town master** row opens the synced agent
  picker in **Sounds**; the separate **Greeting on start** switch is browser-only.
- **This World** holds **Herdr and connection details** (Herdr version,
  upgrade or setup, connection address), **World name**, update checks,
  **Reload page** and **Log out**. **Help** opens the tutorial, this file,
  troubleshooting, issues, the community Discord and the changelog in a new tab. **Features and shortcuts**
  opens the [generated public feature reference](https://herdr.world/features/).
- **Commands** lists what Cmd+K offers for the open workspace, tab and pane
  (**new workspace** finds **Create workspace**). A command Cmd+K refuses is
  shown greyed with its reason, and runs only through Cmd+K for the active
  connection; when Cmd+K cannot act, its commands leave Settings.
- The search finds a setting by its name, its words and its choices:
  **lighting** and **night** find Town's time of day, **font size** finds the
  terminal, interface and chat sizes, **sounds** finds sound on this device,
  **weather** finds the Weather source's place and on/off.
  The control in the result changes the setting at once.
- **Cmd+K** (`Ctrl+K`) finds the same settings and commands. A choice offers
  each option (**night** → **Town time of day: Night**), a switch offers
  **turn on/off** and a size offers **larger/smaller**; Enter applies it.
- Each row's link button copies an address ending in
  **`?setting=<id>`** (for example `?setting=town.time-of-day`), or
  **`?setting=<tab>`** such as `?setting=help`. Opening it opens Settings at
  that row, highlighted. The old `?settings=next` preview switch is ignored.
- On a phone the Menu and Settings are sheets: swipe the handle down to close.
  Settings is full height; tabs scroll sideways and wide controls take their
  own line.
