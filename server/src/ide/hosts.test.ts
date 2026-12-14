import { expect, test } from "bun:test";
import { systemForward } from "./hosts";

// The test runner refuses any real ssh, so one started here fails the run.
test("a host's IDE path that ssh would expand starts no ssh", async () => {
  const forward = systemForward({});
  for (const path of ["/x/${GITHUB_TOKEN}/ide.sock", "/x/%h/ide.sock"])
    expect(await forward("dev-box", path, "/tmp/ide.sock").exited).toBeNull();
});
