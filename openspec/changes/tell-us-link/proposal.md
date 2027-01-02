## Why

Only a few people outside the project are visible (issue reporters, one pull
request, a few forks). The simplest way to learn who uses World is to ask.

## What Changes

- Help (**What can I do here?**, atop **What's new** and at the foot of every
  other tab) and the Town Master's **What's new** show a small **Using World?
  Tell us on Discord or in Discussions** line: the community Discord first,
  the Show and tell discussions second, where the pinned "Using World? Tell
  us" discussion sits on top (#1998). It sends nothing and blocks nothing.
- The Menu's **Help and community** group offers **Tell us on Discord** and
  **Tell us in Discussions** too, and keeps them after a dismissal.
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
- Code (#1998): `web/src/settings/ShortMenu.tsx`.
- Tests: `web/src/world/TellUs.quick.browser.test.ts`,
  `web/src/settings/ShortMenu.test.tsx`.
