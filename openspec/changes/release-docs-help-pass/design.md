## Context

See proposal.md. Release-please already renders a configured PR footer, and the
curated-notes helper keeps it while appending its own note. Help declarations
also supply What's new and generated help pages. Town master installation is
pending #1388.

## Decisions

- Put the checklist in the existing footer so both stable and RC PRs receive it.
- Keep coverage review manual: file changes and PR titles cannot reliably decide
  whether an existing explanation still covers a user-visible change. Existing
  help validation and site generation check the reviewed sources.
- Record the compared tag and head in the PR and review new changes on refresh.
  Release-please may rewrite the body; the guide explains restoring the review.
- Use the existing release PR config test to protect the checklist's surfaces,
  gap resolution and the retained owner merge/tag instructions. No new model is
  useful for a static text template; full verification remains in PR CI (Q41).

## Risks / Trade-offs

Manual coverage can miss a change; links from each user-visible change and
independent release review make omissions visible. No runtime or store changes.
