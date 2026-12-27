import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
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
