import { expect } from "bun:test";
import { join } from "node:path";
export function certificate(home: string, id: string, san: string) {
  const cert = join(home, id + ".pem"),
    key = join(home, id + ".key");
  expect(
    Bun.spawnSync([
      "openssl",
      "req",
      "-x509",
      "-nodes",
      "-newkey",
      "ec",
      "-pkeyopt",
      "ec_paramgen_curve:prime256v1",
      "-subj",
      "/CN=localhost",
      "-addext",
      "subjectAltName=" + san,
      "-keyout",
      key,
      "-out",
      cert,
    ]).exitCode,
  ).toBe(0);
  return { cert, key };
}
