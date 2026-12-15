import { UpdateReviewView } from "./UpdateReviewView";
import type { TextSummary, UpdateChange } from "./updateReply";

const short = (commit: string | null) => commit?.slice(0, 12) ?? "nothing yet";
const bytes = (size: number) => `${size} byte${size === 1 ? "" : "s"}`;

function TextLines({ summary }: { summary: TextSummary }) {
  if (summary.tooLarge)
    return (
      <p className="share-note">
        Both versions have too many lines to compare here; only the sizes are
        shown.
      </p>
    );
  return (
    <>
      <p className="share-note">
        {summary.added} line{summary.added === 1 ? "" : "s"} added,{" "}
        {summary.removed} removed.
      </p>
      <pre className="update-lines" aria-label="Changed lines">
        {summary.lines.join("\n")}
        {summary.truncated ? "\n…" : ""}
      </pre>
    </>
  );
}

/** What an update would change, or did: commits and paths, or sizes and lines. */
export function UpdateChangeView({ change }: { change: UpdateChange }) {
  if (change.kind === "repository")
    return (
      <div className="update-change" data-kind="repository">
        <p>
          Branch {change.branch} moves from {short(change.from)} to{" "}
          {short(change.to)}: {change.commits} commit
          {change.commits === 1 ? "" : "s"}, {change.filesTotal} changed file
          {change.filesTotal === 1 ? "" : "s"}.
        </p>
        {change.review ? <UpdateReviewView review={change.review} /> : null}
        {!change.review && change.files.length ? (
          <ul className="update-files" aria-label="Changed files">
            {change.files.map((file) => (
              <li key={file}>{file}</li>
            ))}
          </ul>
        ) : null}
        {!change.review && change.filesTotal > change.files.length ? (
          <p className="share-note">
            Showing the first {change.files.length} of {change.filesTotal}.
          </p>
        ) : null}
      </div>
    );
  return (
    <div className="update-change" data-kind="file">
      <p>
        {change.sizeBefore === null
          ? `A new file of ${bytes(change.sizeAfter)}.`
          : `The file goes from ${bytes(change.sizeBefore)} to ${bytes(change.sizeAfter)}${change.differs ? "" : ", with the same content"}.`}
      </p>
      {change.text ? <TextLines summary={change.text} /> : null}
    </div>
  );
}
