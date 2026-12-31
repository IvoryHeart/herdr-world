import { afterAll, beforeAll, expect, test } from "bun:test";
import { Window as BrowserWindow } from "happy-dom";
import { workspaceFileUrl } from "../workspaceFileUrl";
import {
  isSafeMarkdownUrl,
  renderMarkdown,
  sanitizeMarkdownHtml,
} from "./markdown";

// Security regressions adapted from Roamgate #567, commit
// ded99da2f6ccf8ed3fa85ae29e27011598ec4b04.
const browser = new BrowserWindow({ url: "https://world.example.test/" });
const saved = new Map<string, PropertyDescriptor | undefined>();
beforeAll(() => {
  for (const key of ["DOMParser", "NodeFilter"]) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: Reflect.get(browser, key),
    });
  }
});
afterAll(() => {
  for (const [key, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
  browser.close();
});

function document(html: string) {
  return new browser.DOMParser().parseFromString(html, "text/html");
}

test("URL guard rejects controls embedded in unsafe schemes", () => {
  for (const scheme of ["javascript:", "vbscript:", "data:"]) {
    for (let code = 0; code <= 32; code++) {
      expect(
        isSafeMarkdownUrl(
          `${scheme.slice(0, 2)}${String.fromCharCode(code)}${scheme.slice(2)}x`,
        ),
      ).toBe(false);
    }
    expect(
      isSafeMarkdownUrl(`${scheme.slice(0, 2)}\u007f${scheme.slice(2)}x`),
    ).toBe(false);
  }
});

test("URL guard rejects empty URLs and mixed-slash network paths", () => {
  for (const value of [
    "",
    " \t\r\n",
    "//other.example.test/x",
    "/\\other.example.test/x",
    "\\/other.example.test/x",
    "\\\\other.example.test/x",
    "/\t\\other.example.test/x",
  ]) {
    expect(isSafeMarkdownUrl(value)).toBe(false);
  }
});

test("sanitizer removes unsafe href and src after HTML decoding, including Chat mode", () => {
  for (const sourceFileLinks of [false, true]) {
    for (const value of [
      "java&#9;script:x",
      "java&#10;script:x",
      "java&#13;script:x",
      "&#1;javascript:x",
      "JaVa&#9;ScRiPt:x",
      "vb&#10;script:x",
      "data:text/html,x",
      "/\\other.example.test/x",
      "\\/other.example.test/x",
      "\\\\other.example.test/x",
      "/&#9;\\other.example.test/x",
    ]) {
      const result = document(
        sanitizeMarkdownHtml(
          `<a href="${value}">link</a><img src="${value}">`,
          { sourceFileLinks },
        ),
      );
      expect(result.querySelector("a")!.getAttribute("href")).toBeNull();
      expect(result.querySelector("img")!.getAttribute("src")).toBeNull();
    }
  }
  expect(
    document(renderMarkdown("[link](java&#9;script:x)"))
      .querySelector("a")!
      .getAttribute("href"),
  ).toBeNull();
});

test("retained URLs follow the URL parser scheme and origin boundaries", () => {
  const base = "https://world.example.test/docs/";
  const values = [
    "java\tscript:x",
    "java\nscript:x",
    "java\rscript:x",
    "/\\other.example.test/x",
    "\\/other.example.test/x",
    "\\\\other.example.test/x",
    "docs/guide.md",
    "../guide.md",
    "/review/1",
    "#part",
    "https://other.example.test/x",
    "mailto:person@example.test",
  ];
  // Negative controls confirm the independent URL parser sees the original gap.
  expect(new URL(values[0]!, base).protocol).toBe("javascript:");
  expect(new URL(values[3]!, base).origin).toBe("https://other.example.test");
  const result = document(
    sanitizeMarkdownHtml(
      values
        .map((value) => `<a href="${value}">link</a><img src="${value}">`)
        .join(""),
    ),
  );
  const retained = [...result.querySelectorAll("[href], [src]")];
  expect(retained.length).toBe(12);
  for (const element of retained) {
    const value = element.getAttribute("href") ?? element.getAttribute("src")!;
    const parsed = new URL(value, base);
    expect(["http:", "https:", "mailto:"]).toContain(parsed.protocol);
    if (!/^(https?:|mailto:)/i.test(value))
      expect(parsed.origin).toBe(new URL(base).origin);
  }
});

test("ordinary URLs stay as written and qualified workspace resources survive", () => {
  const resource = workspaceFileUrl(
    { connectionId: "synthetic", serverRuntimeGeneration: 7 },
    "workspace",
    "docs/a b.png",
    { inline: true, revision: 3 },
  );
  for (const value of [
    "https://example.test/x",
    "HTTP://example.test/x",
    "mailto:person@example.test",
    "docs/a%20b.md",
    "../guide.md",
    "/review/1",
    "#part",
    resource,
  ]) {
    expect(isSafeMarkdownUrl(value)).toBe(true);
    const result = document(
      sanitizeMarkdownHtml(`<a href="${value}">link</a><img src="${value}">`),
    );
    expect(result.querySelector("a")!.getAttribute("href")).toBe(value);
    expect(result.querySelector("img")!.getAttribute("src")).toBe(value);
  }
  const image = document(
    sanitizeMarkdownHtml('<img src="a.png">', {
      imageUrlResolver: () => resource,
    }),
  );
  expect(image.querySelector("img")!.getAttribute("src")).toBe(resource);
  const link = document(
    sanitizeMarkdownHtml('<a href="guide.md#setup">guide</a>', {
      documentPath: "docs/README.md",
      linkUrlResolver: () => resource,
    }),
  );
  expect(link.querySelector("a")!.getAttribute("href")).toBe(resource);
  expect(link.querySelector("a")!.getAttribute("data-document-path")).toBe(
    "docs/guide.md",
  );
  expect(link.querySelector("a")!.getAttribute("data-document-fragment")).toBe(
    "setup",
  );
});

test("Chat source-file links retain their local navigation attributes", () => {
  for (const value of [
    "src/main.ts:12",
    "main.ts:9",
    "my file.ts:9",
    "notes v2.md:3:1",
    "C:\\project\\demo\\main.ts:5",
    "src/a%20b.ts#L12",
  ]) {
    const link = document(
      sanitizeMarkdownHtml(`<a href="${value}">source</a>`, {
        sourceFileLinks: true,
        sourceFolder: "/project/demo",
      }),
    ).querySelector("a")!;
    expect(link.getAttribute("href")).toBe("#");
    expect(link.getAttribute("data-source-file")).toBe(value);
  }
  const link = document(
    renderMarkdown("[source](my&#32;file.ts:9)", {
      sourceFileLinks: true,
      sourceFolder: "/project/demo",
    }),
  ).querySelector("a")!;
  expect(link.getAttribute("href")).toBe("#");
  expect(link.getAttribute("data-source-file")).toBe("my file.ts:9");
});

test("agent file paths open exactly as written, with the rule on hover (#1981)", () => {
  const body = (text: string, options: Parameters<typeof renderMarkdown>[1]) =>
    document(renderMarkdown(text, options));
  const linked = body(
    "[report](/srv/example/project/.agents/report.md:7) [rel](notes.md:3) [home](~/notes.md) [up](/srv/example/../secret.md)",
    { sourceFileLinks: true, sourceFolder: "/srv/example/project/web" },
  );
  const anchors = [...linked.querySelectorAll("a")];
  expect(anchors.map((anchor) => anchor.textContent)).toEqual([
    "report",
    "rel",
  ]);
  expect(anchors[0]!.getAttribute("data-source-file")).toBe(
    "/srv/example/project/.agents/report.md:7",
  );
  expect(anchors[0]!.getAttribute("title")).toBe(
    "Open /srv/example/project/.agents/report.md at line 7",
  );
  expect(anchors[1]!.getAttribute("title")).toBe(
    "notes.md at line 3, relative to /srv/example/project/web",
  );
  const refused = [...linked.querySelectorAll(".source-file-refused")];
  expect(refused.map((span) => span.textContent)).toEqual(["home", "up"]);
  expect(refused[0]!.getAttribute("title")).toContain("~ path");
  expect(refused[1]!.getAttribute("title")).toContain("'..'");

  // No folder published: a relative path stays plain text with a reason;
  // a Ranger reply opens it in its source workspace instead.
  const unknown = body("[rel](notes.md:3) see `src/a.ts:4`", {
    sourceFileLinks: true,
  });
  expect(unknown.querySelector("a")).toBeNull();
  expect(
    unknown.querySelector(".source-file-refused")?.getAttribute("title"),
  ).toContain("published no folder");
  const ranger = body("[rel](notes.md:3)", {
    sourceFileLinks: true,
    sourceInWorkspace: true,
  }).querySelector("a")!;
  expect(ranger.getAttribute("data-source-file")).toBe("notes.md:3");
  expect(ranger.getAttribute("title")).toContain("reply's workspace");

  // Agent text with no opener here never becomes an address on World's
  // origin; World's own routes and web links in other Markdown stay links.
  const plain = body(
    "[report](/srv/example/project/report.md) [web](https://example.test/x)",
    { refuseLocalLinks: true },
  );
  expect([...plain.querySelectorAll("a")].map((a) => a.textContent)).toEqual([
    "web",
  ]);
  expect(
    plain.querySelector(".source-file-refused")?.getAttribute("title"),
  ).toContain("Open the agent's Chat");
  expect(
    body("[review](/review/1)", {}).querySelector("a")?.getAttribute("href"),
  ).toBe("/review/1");
});

test("Chat markdown preserves Unicode headings, nested lists and literal code", () => {
  const result = document(
    renderMarkdown(
      [
        "\u4e2d\u6587",
        "----",
        "",
        "intro",
        "01. first",
        "    - nested",
        "",
        "~~~html",
        '<img src=x onerror="alert(1)">',
        "~~~",
      ].join("\n"),
      { breaks: true, sourceFileLinks: true },
    ),
  );
  expect(result.querySelector("h2")?.textContent).toBe("\u4e2d\u6587");
  expect(result.querySelector("p")?.textContent).toBe("intro");
  expect(result.querySelector("ol > li > ul > li")?.textContent).toBe("nested");
  expect(result.querySelector("pre code")?.textContent).toBe(
    '<img src=x onerror="alert(1)">\n',
  );
  expect(result.querySelector("img")).toBeNull();
});
