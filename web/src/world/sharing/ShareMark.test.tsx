import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { HostShare } from "../../../../shared/hostShare";
import { ShareMark } from "./ShareMark";

const share: HostShare = {
  shareId: "demo",
  role: "owner",
  access: "shared-account",
  engine: "docker",
};

test("the mark says shared and the access mode; a shared account warns in its tooltip", () => {
  const markup = renderToStaticMarkup(<ShareMark share={share} />);
  expect(markup).toContain("Shared · shared account");
  expect(markup).toContain('data-share-access="shared-account"');
  expect(markup).toContain("trusted teammates only");
  // Owner-facing words, not the share's internal role names.
  expect(markup).toContain("you share it with people you invited");
  expect(markup).not.toMatch(/you are the (owner|recipient)/);
  const invited = renderToStaticMarkup(
    <ShareMark share={{ ...share, role: "recipient" }} />,
  );
  expect(invited).toContain("someone shares it with you");
});

test("a per-person share is marked as such and carries no trusted-teammates warning", () => {
  const markup = renderToStaticMarkup(
    <ShareMark share={{ ...share, access: "per-person" }} />,
  );
  expect(markup).toContain("Shared · per person");
  expect(markup).not.toContain("trusted teammates only");
});
