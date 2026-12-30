import { writeFile } from "node:fs/promises";
import { join, posix } from "node:path";

/** Add site-only counting after every page has been rendered. */
export async function addSiteAnalytics(
  directory: string,
  code: string | undefined,
): Promise<boolean> {
  const identifier = code?.trim() ?? "";
  if (
    identifier &&
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(identifier)
  ) {
    throw new Error(
      "SITE_ANALYTICS_CODE must be a GoatCounter site code, not a URL",
    );
  }
  const endpoint = identifier
    ? `https://${identifier}.goatcounter.com/count`
    : "";
  for await (const path of new Bun.Glob("**/*.html").scan({ cwd: directory })) {
    const prefix = posix.relative(posix.dirname(path), ".") || ".";
    const page = `/${path.replace(/index\.html$/, "")}`;
    const note = endpoint
      ? "We count pages, referring sites, install-copy clicks and release/download clicks with GoatCounter. No cookies, browser storage, personal data or visitor identifiers; no cross-site tracking. Do Not Track is honoured."
      : "Analytics is disabled. No page views or clicks are counted.";
    const rewriter = new HTMLRewriter()
      .on('meta[http-equiv="Content-Security-Policy"]', {
        element(element) {
          if (!endpoint) return;
          const policy = element.getAttribute("content") ?? "";
          // Only extend the network destination; no external executable code.
          const directives = policy.split(";").map((part) => part.trim());
          const connect = directives.findIndex((part) =>
            part.startsWith("connect-src "),
          );
          if (connect < 0) directives.push(`connect-src 'self' ${endpoint}`);
          else directives[connect] += ` ${endpoint}`;
          element.setAttribute("content", directives.join("; "));
        },
      })
      .on("body", {
        element(element) {
          // Features omits the optional <head> tag. All pages have a body.
          if (endpoint) {
            element.append(
              `<script defer src="${prefix}/analytics.js" data-site-analytics="${endpoint}" data-page="${page}"></script>`,
              { html: true },
            );
          }
          element.append(
            `<p class="shell tutorial-footer" data-site-privacy><strong>Privacy:</strong> ${note}</p>`,
            { html: true },
          );
        },
      });
    const file = join(directory, path);
    const html = await rewriter.transform(new Response(Bun.file(file))).text();
    await writeFile(file, html);
  }
  return Boolean(endpoint);
}
