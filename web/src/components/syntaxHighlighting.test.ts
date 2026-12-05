import { describe, expect, test } from "bun:test";
import { hljs } from "diff2html/lib-esm/ui/js/highlight.js-slim";
import { html } from "diff2html";
import { Window } from "happy-dom";
import directHighlighter from "highlight.js/lib/core";
import webPackage from "../../package.json";
import {
  highlightCodeTokens,
  highlightDiffCode,
  syntaxLanguageHintForPath,
} from "./syntaxHighlighting";

describe("syntaxLanguageHintForPath", () => {
  test("uses the requested highlight.js version throughout the diff renderer", () => {
    expect(hljs).toBe(directHighlighter);
    expect(hljs.versionString).toBe(webPackage.dependencies["highlight.js"]);
  });

  test("normalizes common code extensions", () => {
    expect(syntaxLanguageHintForPath("src/App.tsx")).toBe("typescript");
    expect(syntaxLanguageHintForPath("config/settings.jsonc")).toBe("json");
    expect(syntaxLanguageHintForPath("styles/theme.sass")).toBe("scss");
    expect(syntaxLanguageHintForPath("docs/guide.mdx")).toBe("markdown");
  });

  test("recognizes extensionless language files", () => {
    expect(syntaxLanguageHintForPath("services/api/Dockerfile")).toBe(
      "dockerfile",
    );
    expect(syntaxLanguageHintForPath("scripts/Makefile")).toBe("makefile");
    expect(syntaxLanguageHintForPath("app/Gemfile")).toBe("ruby");
    expect(syntaxLanguageHintForPath("config/.env.local")).toBe("bash");
  });

  test("supports Windows paths and falls back safely", () => {
    expect(syntaxLanguageHintForPath("src\\worker.ps1")).toBe("powershell");
    expect(syntaxLanguageHintForPath("README")).toBe("plaintext");
    expect(syntaxLanguageHintForPath("archive.unknownlang")).toBe(
      "unknownlang",
    );
  });

  test("returns reusable highlight.js token ranges", async () => {
    const text = 'const markup = "<tag>&"; const answer: number = 42;';
    const tokens = await highlightCodeTokens(text, "src/answer.ts");
    const keyword = tokens.find((token) => token.className === "hljs-keyword");
    const number = tokens.find((token) => token.className === "hljs-number");

    expect(keyword && text.slice(keyword.from, keyword.to)).toBe("const");
    expect(number && text.slice(number.from, number.to)).toBe("42");
    expect(tokens.every((token) => token.to > token.from)).toBe(true);
  });
});

for (const mode of ["split", "unified"] as const) {
  test(`${mode} diff highlighting preserves edits, EOF markers and multiline comments`, async () => {
    const browser = new Window();
    try {
      const root = browser.document.createElement("div");
      const file = browser.document.createElement("div");
      file.className = "diff-file-html";
      file.dataset.syntaxPath = "src/comment.ts";
      file.innerHTML = html(
        [
          'diff --git "a/src/comment.ts" "b/src/comment.ts"',
          '--- "a/src/comment.ts"',
          '+++ "b/src/comment.ts"',
          "@@ -1,4 +1,4 @@",
          " /* comment",
          "- * before <tag>&",
          "+ * after <tag>&",
          "  */",
          " const value = 1;",
          "\\ No newline at end of file",
          "",
        ].join("\n"),
        {
          drawFileList: false,
          matching: "lines",
          outputFormat: mode === "split" ? "side-by-side" : "line-by-line",
        },
      );
      root.append(file);
      const contents = () =>
        [...file.querySelectorAll(".d2h-code-line-ctn")].map(
          (line) => line.textContent,
        );
      const before = contents();
      const editContents = () =>
        [...file.querySelectorAll("ins, del")].map((edit) => [
          edit.tagName,
          edit.textContent,
        ]);
      const edits = editContents();
      expect(edits.length).toBeGreaterThan(0);
      expect(before).toContain(" No newline at end of file");
      await highlightDiffCode(root as unknown as HTMLElement, mode);
      expect(contents()).toEqual(before);
      expect(editContents()).toEqual(edits);
      for (const word of ["before", "after"]) {
        const line = [...file.querySelectorAll(".d2h-code-line-ctn")].find(
          (line) => line.textContent?.includes(word),
        )!;
        expect(
          [...line.querySelectorAll(".hljs-comment")]
            .map((span) => span.textContent)
            .join(""),
        ).toBe(` * ${word} <tag>&`);
      }
      expect(file.querySelector("tag")).toBeNull();
      await highlightDiffCode(root as unknown as HTMLElement, mode);
      expect(contents()).toEqual(before);
      expect(editContents()).toEqual(edits);
    } finally {
      await browser.close();
    }
  });
}
