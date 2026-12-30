## Why

Only a few people outside the project are visible (issue reporters, one pull
request, a few forks). The simplest way to learn who uses World is to ask.

## What Changes

- Help (**What can I do here?**, every tab including **What's new**) and the
  Town Master's **What's new** show a small **Tell us you use World** link to
  the Show and tell discussions, where the pinned "Using World? Tell us"
  discussion sits on top. It sends nothing and blocks nothing.
- Its **✕** hides it in this browser, everywhere at once
  (`help.tellUsDismissed`, a per-browser preference in the storage catalog).
- The README, an optional "Share your setup" issue template and the release
  notes template carry the same link.

## Impact

- Code: `web/src/help/TellUs.tsx`, `HelpPanel.tsx`,
  `web/src/features/town-master/TownMasterCard.tsx`,
  `web/src/settings/publicLinks.ts`, `server/src/storage/catalog.ts`.
- Docs: `README.md`, `.github/ISSUE_TEMPLATE/share-your-setup.yml`,
  `docs/releases/TEMPLATE.md`, `docs/release.md`.
- Tests: `web/src/world/TellUs.quick.browser.test.ts`.
