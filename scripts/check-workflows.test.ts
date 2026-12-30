import { expect, test } from "bun:test";
import { releaseAsset, verifyDigest } from "./check-workflows";

test("the pinned actionlint archive is chosen per machine and refused on a digest mismatch", () => {
  expect(releaseAsset("linux", "x64")).toEqual({
    name: "actionlint_1.7.12_linux_amd64.tar.gz",
    sha256: "8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8",
    url: "https://github.com/rhysd/actionlint/releases/download/v1.7.12/actionlint_1.7.12_linux_amd64.tar.gz",
  });
  expect(releaseAsset("darwin", "arm64").name).toBe(
    "actionlint_1.7.12_darwin_arm64.tar.gz",
  );
  expect(() => releaseAsset("win32", "x64")).toThrow("not pinned");
  const bytes = new TextEncoder().encode("archive");
  const digest = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
  expect(() => verifyDigest(bytes, digest)).not.toThrow();
  expect(() => verifyDigest(bytes, "0".repeat(64))).toThrow("expected");
});
