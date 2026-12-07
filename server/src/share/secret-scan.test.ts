import { expect, test } from "bun:test";
import { looksLikeSecret, secretFileKind, secretKindsIn } from "./secret-scan";

// Built from parts so no credential-shaped literal sits in the source.
const fake = {
  github: ["gh", "p_", "A1b2C3d4".repeat(5)].join(""),
  sk: ["s", "k-", "x9Y8z7W6".repeat(4)].join(""),
  aws: ["AK", "IA", "ABCDEFGH23456789"].join(""),
  key: ["-----BEGIN ", "OPENSSH PRIVATE", " KEY-----"].join(""),
  jwt: ["ey", "J", "abcdefghijkl", ".", "mnopqrstuvwx"].join(""),
};

test("each kind is named, once each, and never echoes the secret", () => {
  const text = `a=${fake.github}\nb=${fake.sk}\n${fake.key}\nc=${fake.aws} ${fake.github}\nd=${fake.jwt}`;
  const kinds = secretKindsIn(text);
  expect(kinds).toEqual([
    "private key",
    "API key (sk-)",
    "GitHub token",
    "AWS access key",
    "JSON web token",
  ]);
  for (const kind of kinds) expect(text.includes(kind)).toBe(false);
  expect(looksLikeSecret(fake.aws)).toBe(true);
});

test("ordinary code and words are not secrets", () => {
  const code = [
    "const desk-window-controls-and-more = 1;",
    "task-summary-normalization-and-redaction",
    "ghp_short",
    "AKIA lowercase akiaabcdefghijklmnop",
    "export function eyJump() {}",
  ].join("\n");
  expect(secretKindsIn(code)).toEqual([]);
  expect(looksLikeSecret(code)).toBe(false);
});

test("environment files and private SSH keys are known by name; examples and public halves are not", () => {
  expect(secretFileKind("app/.env")).toBe("environment file");
  expect(secretFileKind(".env.production")).toBe("environment file");
  expect(secretFileKind("deploy/id_ed25519")).toBe("private SSH key file");
  expect(secretFileKind(".env.example")).toBeNull();
  expect(secretFileKind("deploy/id_ed25519.pub")).toBeNull();
  expect(secretFileKind("src/environment.ts")).toBeNull();
});
