import { describe, expect, test } from "bun:test";
import {
  CONTAINER_UNSUPPORTED_MESSAGE,
  ContainerUnsupportedError,
  refuseSshToContainer,
} from "./container-refusal";
import { createCoreUploads } from "./uploads";
import { type CoreHost, coreHostForProfile, coreHostScope } from "./host";

const container = {
  engine: "docker" as const,
  shareId: "demo",
};
const sshArgv = ["ssh", "box@herdr-world-share-demo", "true"];

describe("a share container host has no SSH route of its own", () => {
  test("an ssh argv built for a container host is refused plainly", () => {
    expect(() =>
      refuseSshToContainer({ sharedContainer: container }, sshArgv),
    ).toThrow(ContainerUnsupportedError);
    expect(() =>
      refuseSshToContainer({ sharedContainer: container }, sshArgv),
    ).toThrow(CONTAINER_UNSUPPORTED_MESSAGE);
  });

  test("any other argv, and any other host, passes unchanged", () => {
    const local = ["git", "status"];
    expect(refuseSshToContainer({ sharedContainer: container }, local)).toBe(
      local,
    );
    expect(refuseSshToContainer({}, sshArgv)).toBe(sshArgv);
    expect(refuseSshToContainer(null, sshArgv)).toBe(sshArgv);
  });

  test("the host made for a container profile is marked and its usage scope is its own", () => {
    const host: CoreHost = coreHostForProfile({
      id: "share-docker-demo",
      label: "Shared",
      type: "container",
      runtime: "herdr-core",
      container_engine: "docker",
      share_id: "demo",
      auto_connect: true,
    });
    expect(host.sharedContainer).toEqual(container);
    expect(coreHostScope(host)).toBe("container:docker:demo");
    expect(coreHostScope({ destination: "dev@example.test" })).toBe(
      "ssh:dev@example.test",
    );
    expect(coreHostScope({})).toBe("local");
  });

  test("uploads to a container answer 501 and stage nothing", async () => {
    const uploads = createCoreUploads(
      {
        destination: "box@herdr-world-share-demo",
        sharedContainer: container,
        windows: false,
      },
      { signal: new AbortController().signal },
    );
    const request = new Request("http://world.example.invalid/upload", {
      method: "POST",
      body: new Uint8Array([1]),
    });
    for (const response of [
      await uploads.image(request),
      await uploads.file(request, "a.txt", () => true),
    ]) {
      expect(response.status).toBe(501);
      expect(await response.json()).toEqual({
        error: CONTAINER_UNSUPPORTED_MESSAGE,
      });
    }
  });
});
