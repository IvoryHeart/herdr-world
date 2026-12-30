import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { loadNoticePlainDetail } from "./NoticeContent";
import NoticePlainDetail from "./NoticePlainDetail";

test("a toast shows plain words and keeps the code and host behind Details", () => {
  const html = renderToStaticMarkup(
    <NoticePlainDetail
      notice={{
        kind: "error",
        message: "Plugin action failed",
        detail: "plugin_not_found: plugin not found",
        hostLabel: "Default",
      }}
    />,
  );
  expect(html).toContain("<p>That plugin is not installed on this host.</p>");
  expect(html).toContain("<summary>Details</summary>");
  expect(html).toContain(
    "<code>Default: plugin_not_found: plugin not found</code>",
  );
  expect(html.indexOf("plugin_not_found")).toBeGreaterThan(
    html.indexOf("<details"),
  );
});

test("the room shell explanation keeps the host and original refusal in Details", () => {
  const html = renderToStaticMarkup(
    <NoticePlainDetail
      notice={{
        kind: "error",
        message: "Room shell unavailable",
        detail:
          "Herdr Float is not installed on this host. Install it to use Shell.",
        hostLabel: "Beta",
        rawDetail: "plugin_not_found: plugin not found",
      }}
    />,
  );
  expect(html).toContain(
    "<p>Herdr Float is not installed on this host. Install it to use Shell.</p>",
  );
  expect(html).toContain("<summary>Details</summary>");
  expect(html).toContain(
    "<code>Beta: plugin_not_found: plugin not found</code>",
  );
});

test("a plain detail with no host has no Details", () => {
  const html = renderToStaticMarkup(
    <NoticePlainDetail
      notice={{
        kind: "info",
        message: "Connection is paused",
        detail: "Resume the connection before sending actions to Herdr.",
      }}
    />,
  );
  expect(html).toBe(
    "<p>Resume the connection before sending actions to Herdr.</p>",
  );
});

test("a chunk that cannot load falls back to the notice's raw text, never throws", async () => {
  // A stale tab asks for a chunk the updated server no longer has.
  const failing = () => Promise.reject(new Error("Failed to fetch module"));
  for (let attempt = 0; attempt < 2; attempt++) {
    const loaded = await loadNoticePlainDetail(failing);
    const html = renderToStaticMarkup(
      <loaded.default
        notice={{
          kind: "error",
          message: "Action failed",
          detail: "plugin_not_found: plugin not found",
        }}
      />,
    );
    expect(html).toBe("<p>plugin_not_found: plugin not found</p>");
  }
});

test("command output keeps its own block and title", () => {
  const html = renderToStaticMarkup(
    <NoticePlainDetail
      notice={{
        kind: "info",
        message: "Ran",
        detail: "line one\nline two",
        detailMode: "output",
        detailTitle: "Output",
      }}
    />,
  );
  expect(html).toContain('<div class="toast-output-title">Output</div>');
  expect(html).toContain("<pre>line one\nline two</pre>");
});
