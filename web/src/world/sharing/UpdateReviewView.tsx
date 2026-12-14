import type { ChangeReview, ReviewEntry } from "../../../../shared/shareReview";

const NOTES: Record<NonNullable<ReviewEntry["note"]>, string> = {
  binary: "A binary file: no text diff.",
  large: "Too large to show a diff.",
  cut: "The diff is cut here; the rest is not shown.",
  skipped:
    "No diff is shown for this one (a submodule, or the limit was reached).",
};

function Entry({ entry }: { entry: ReviewEntry }) {
  return (
    <li
      className="update-review-file"
      data-flagged={entry.flags.length ? "true" : undefined}
    >
      <p>
        <strong>{entry.path}</strong> ({entry.change}
        {entry.added !== null ? `, +${entry.added} −${entry.removed}` : ""})
      </p>
      {entry.flags.length ? (
        <ul className="update-review-flags" aria-label="Look at this file">
          {entry.flags.map((flag) => (
            <li key={flag.label} data-kind={flag.kind}>
              {flag.label}
            </li>
          ))}
        </ul>
      ) : null}
      {entry.diff?.length ? (
        <pre className="update-lines" aria-label={`Changes in ${entry.path}`}>
          {entry.diff.join("\n")}
        </pre>
      ) : null}
      {entry.note ? <p className="share-note">{NOTES[entry.note]}</p> : null}
    </li>
  );
}

/**
 * What a pull would bring, file by file, as the service made it from the
 * container's commits in a quarantine: flagged files first, then the diffs.
 */
export function UpdateReviewView({ review }: { review: ChangeReview }) {
  return (
    <div className="update-review" aria-label="What the pull would change">
      {review.attention.length ? (
        <div className="update-review-attention" role="note">
          <strong>Look before you pull</strong>
          <ul>
            {review.attention.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {review.unavailable ? (
        <p className="share-note">{review.unavailable}</p>
      ) : null}
      <ul className="update-review-files">
        {review.entries.map((entry, at) => (
          // Two file names can look the same once their unsafe characters
          // are marked; the list never changes while it is shown.
          // biome-ignore lint/suspicious/noArrayIndexKey: see above
          <Entry key={at} entry={entry} />
        ))}
      </ul>
      {review.total > review.entries.length ? (
        <p className="share-note">
          Showing the first {review.entries.length} of {review.total} files.
        </p>
      ) : null}
    </div>
  );
}
