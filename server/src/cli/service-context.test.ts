import { expect, test } from "bun:test";
import { basename } from "node:path";
import {
  resolveServicePaths,
  resolveServicePlatform,
} from "../config/service-definitions";
import {
  accessUrls,
  changeConnectionServiceState,
  readServiceAccess,
  readServiceSetup,
} from "./service-context";
import { createTestCli } from "./test-context";

for (const platform of ["linux", "darwin", "win32"]) {
  test(`${platform} connection restart splits managed stop and start`, () => {
    const cli = createTestCli({
      runtime: { platform, uid: 1000 },
      runCommand: () => 0,
    });
    try {
      expect(changeConnectionServiceState(cli.context, "stop")).toBe(0);
      expect(changeConnectionServiceState(cli.context, "start")).toBe(0);
      const paths = resolveServicePaths(
        resolveServicePlatform(platform),
        cli.home,
      );
      if (platform === "linux") {
        expect(cli.commands).toEqual(
          ["stop", "start"].map((action) => [
            "systemctl",
            "--user",
            action,
            basename(paths.definition),
          ]),
        );
      } else if (platform === "darwin") {
        expect(cli.commands).toEqual([
          [
            "launchctl",
            "bootout",
            `gui/1000/${basename(paths.definition, ".plist")}`,
          ],
          ["launchctl", "bootstrap", "gui/1000", paths.definition],
        ]);
      } else {
        expect(cli.commands).toEqual([
          ["schtasks.exe", "/End", "/TN", paths.taskName!],
          ["schtasks.exe", "/Run", "/TN", paths.taskName!],
        ]);
      }
    } finally {
      cli.cleanup();
    }
  });
}

test("without a service file the CLI assumes a hand-started World on this computer only", () => {
  const cli = createTestCli();
  try {
    const lan = () => ["192.0.2.20"];
    const handStarted = readServiceAccess(
      readServiceSetup(cli.context.runtime),
    );
    expect(handStarted.host).toBe("127.0.0.1");
    expect(accessUrls(handStarted, lan).lan).toEqual([]);
    cli.writeConfig("HOST=0.0.0.0\nPORT=8787\n");
    const service = readServiceAccess(readServiceSetup(cli.context.runtime));
    expect(service.host).toBe("0.0.0.0");
    expect(accessUrls(service, lan).lan).toEqual(["http://192.0.2.20:8787"]);
  } finally {
    cli.cleanup();
  }
});
