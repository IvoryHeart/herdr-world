import { expect, test } from "bun:test";
import { townSectionLinkOf } from "./townSectionLink";

test("a section link names a per-host building and its host's percent-encoded id", () => {
  expect(townSectionLinkOf("/town/library", "?host=ssh%3Abox.example")).toEqual(
    { place: "library", host: "ssh:box.example" },
  );
  expect(townSectionLinkOf("/town/observatory/", "")).toEqual({
    place: "observatory",
    host: null,
  });
  expect(townSectionLinkOf("/town/apartments", "?host=")).toEqual({
    place: "apartments",
    host: null,
  });
  // Only the four per-host buildings; any other address is not a link.
  for (const path of ["/town", "/town/post", "/board/library", "/town/x/y"])
    expect(townSectionLinkOf(path, "?host=local")).toBeNull();
});
