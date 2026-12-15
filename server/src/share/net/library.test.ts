import { afterEach, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createDirectNetLibrary,
  type DirectNetPorts,
  publishedDirectNet,
} from "./library";
import { irohPin, irohPins, irohTarballUrl } from "./pins";
import { readTarballMember } from "./tarball";
import { paxRecord, pinFor, tarball } from "./testing/tar";

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0))
    rmSync(folder, { recursive: true, force: true });
});
const scratch = () => {
  const folder = mkdtempSync(join(tmpdir(), "share-netlib-"));
  folders.push(folder);
  return folder;
};

const FILE = new TextEncoder().encode("synthetic native library bytes");
const TGZ = tarball([
  { name: "package/package.json", body: new TextEncoder().encode("{}") },
  { name: "package/iroh.test-x64.node", body: FILE },
]);
const PIN = pinFor(TGZ, FILE);
const BINDINGS = { Endpoint: function Endpoint() {} };

function library(over: Partial<DirectNetPorts> = {}) {
  const dataRoot = over.dataRoot ?? scratch();
  const fetched: string[] = [];
  const opened: string[] = [];
  let changes = 0;
  const lib = createDirectNetLibrary({
    platform: "darwin",
    arch: "arm64",
    libc: () => null,
    dataRoot,
    pin: PIN,
    fetch: async (url) => {
      fetched.push(url);
      return new Response(TGZ);
    },
    dlopen: (path) => {
      opened.push(path);
      return BINDINGS;
    },
    changed: () => {
      changes += 1;
    },
    ...over,
  });
  const target = join(dataRoot, "lib", "iroh-1.2.0", PIN.file);
  return { lib, dataRoot, target, fetched, opened, changes: () => changes };
}

test("pins: each supported computer has one build; Intel Macs and musl Linux have none", () => {
  expect(irohPin("darwin", "arm64", null)?.file).toBe("iroh.darwin-arm64.node");
  expect(irohPin("linux", "x64", "gnu")?.file).toBe("iroh.linux-x64-gnu.node");
  expect(irohPin("linux", "arm64", "gnu")?.file).toBe(
    "iroh.linux-arm64-gnu.node",
  );
  expect(irohPin("win32", "x64", null)?.file).toBe("iroh.win32-x64-msvc.node");
  expect(irohPin("win32", "arm64", null)?.file).toBe(
    "iroh.win32-arm64-msvc.node",
  );
  expect(irohPin("darwin", "x64", null)).toBeNull();
  expect(irohPin("linux", "x64", "musl")).toBeNull();
  expect(irohPin("linux", "x64", null)).toBeNull();
  expect(irohPin("freebsd", "x64", null)).toBeNull();
  for (const pin of irohPins()) {
    expect(pin.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(pin.sha512).toMatch(/^sha512-[A-Za-z0-9+/]{86}==$/);
    expect(irohTarballUrl(pin)).toBe(
      `https://registry.npmjs.org/@number0/iroh-${pin.platform}/-/iroh-${pin.platform}-1.2.0.tgz`,
    );
  }
});

test("tarball: reads the one member, through a pax path, and refuses a doubled or missing one", () => {
  expect(readTarballMember(TGZ, "package/iroh.test-x64.node")).toEqual(FILE);
  const viaPax = tarball([
    {
      name: "PaxHeader",
      type: "x",
      body: paxRecord("path", "package/long/iroh.node"),
    },
    { name: "short", body: FILE },
  ]);
  expect(readTarballMember(viaPax, "package/long/iroh.node")).toEqual(FILE);
  // A link under the name is skipped, not followed.
  const linked = tarball([
    { name: "package/x.node", type: "2", body: new Uint8Array() },
  ]);
  expect(() => readTarballMember(linked, "package/x.node")).toThrow(
    "doesn't hold the library",
  );
  const doubled = tarball([
    { name: "package/x.node", body: FILE },
    { name: "package/x.node", body: FILE },
  ]);
  expect(() => readTarballMember(doubled, "package/x.node")).toThrow("twice");
  expect(() =>
    readTarballMember(new Uint8Array([1, 2, 3]), "package/x.node"),
  ).toThrow("readable archive");
});

test("status: an unsupported computer says so and installs nothing", async () => {
  const { lib, fetched } = library({
    pin: null,
    platform: "darwin",
    arch: "x64",
  });
  expect(lib.status()).toEqual({
    state: "unsupported",
    detail: "Direct connections aren't available on this computer.",
    version: "1.2.0",
  });
  expect(await lib.install()).toEqual({
    ok: false,
    why: "Direct connections aren't available on this computer.",
  });
  expect(await lib.load()).toMatchObject({ ok: false });
  expect(fetched).toEqual([]);
});

test("install: downloads, checks both digests, writes privately and renames in; load opens it once", async () => {
  const { lib, target, fetched, opened, changes } = library();
  expect(lib.status().state).toBe("missing");
  expect(await lib.load()).toMatchObject({ ok: false });
  const installing = lib.install();
  expect(lib.status().state).toBe("installing");
  expect(lib.install()).toBe(installing);
  expect(await installing).toEqual({ ok: true });
  expect(fetched).toHaveLength(1);
  expect(lib.status()).toMatchObject({ state: "ready" });
  expect(changes()).toBe(2);
  if (process.platform !== "win32") {
    expect(statSync(target).mode & 0o777).toBe(0o600);
    expect(statSync(join(target, "..")).mode & 0o777).toBe(0o700);
  }
  // Nothing temporary is left beside it.
  expect(readdirSync(join(target, ".."))).toEqual([PIN.file]);
  const first = await lib.load();
  const second = await lib.load();
  expect(first).toEqual({ ok: true, value: BINDINGS as never });
  expect(second).toBe(first);
  expect(opened).toEqual([target]);
  // Installed already: no second download.
  expect(await lib.install()).toEqual({ ok: true });
  expect(fetched).toHaveLength(1);
});

test("install: a download that isn't the pinned tarball, or holds another file, keeps nothing", async () => {
  const other = tarball([
    { name: "package/iroh.test-x64.node", body: new TextEncoder().encode("x") },
  ]);
  for (const [pin, why] of [
    [PIN, "isn't the pinned release"],
    [{ ...pinFor(other, FILE) }, "isn't the pinned one"],
  ] as const) {
    const { lib, target } = library({
      pin,
      fetch: async () => new Response(other),
    });
    const result = await lib.install();
    expect(result).toMatchObject({ ok: false });
    expect((result as { why: string }).why).toContain(why);
    expect(existsSync(target)).toBe(false);
    expect(lib.status()).toMatchObject({ state: "failed" });
    expect(lib.status().detail).toContain(why);
  }
});

test("install: an oversize, failed or non-HTTPS download is refused", async () => {
  const huge = library({
    fetch: async () =>
      new Response("", { headers: { "content-length": String(65 * 2 ** 20) } }),
  });
  expect(await huge.lib.install()).toEqual({
    ok: false,
    why: "The download is larger than World accepts.",
  });
  const missing = library({
    fetch: async () => new Response("no", { status: 404 }),
  });
  expect(await missing.lib.install()).toEqual({
    ok: false,
    why: "The download failed (HTTP 404).",
  });
  const plain = library({
    fetch: async () => {
      const response = new Response(TGZ);
      Object.defineProperty(response, "url", {
        value: "http://example.test/x",
      });
      return response;
    },
  });
  expect(await plain.lib.install()).toEqual({
    ok: false,
    why: "The download didn't stay on HTTPS.",
  });
  // A failed install may be tried again.
  const again = library({
    fetch: async () => {
      throw new Error("offline");
    },
  });
  expect(await again.lib.install()).toEqual({ ok: false, why: "offline" });
});

test("install: a stopped download says so", async () => {
  const stop = new AbortController();
  const { lib } = library({
    fetch: async (_url, init) => {
      stop.abort();
      init.signal?.throwIfAborted();
      return new Response(TGZ);
    },
  });
  expect(await lib.install(stop.signal)).toEqual({
    ok: false,
    why: "The download was stopped.",
  });
});

test("load: a file that isn't the pinned one is refused before it is opened", async () => {
  const { lib, target, opened } = library();
  mkdirSync(join(target, ".."), { recursive: true });
  writeFileSync(target, "another library");
  expect(lib.status()).toMatchObject({ state: "failed" });
  expect(await lib.load()).toMatchObject({ ok: false });
  expect(opened).toEqual([]);
});

test("HERDR_WORLD_IROH_LIB wins over the data folder, is checked the same, and is never installed over", async () => {
  const folder = scratch();
  const explicit = join(folder, "mine.node");
  const { lib, fetched, opened } = library({ explicitPath: explicit });
  expect(lib.status()).toMatchObject({
    state: "failed",
    detail: "HERDR_WORLD_IROH_LIB names no file.",
  });
  expect(await lib.install()).toMatchObject({ ok: false });
  expect(fetched).toEqual([]);
  writeFileSync(explicit, FILE);
  expect(lib.status().state).toBe("ready");
  expect(await lib.load()).toMatchObject({ ok: true });
  expect(opened).toEqual([explicit]);
});

test("load: a native module that isn't iroh fails, and stays failed until the file changes", async () => {
  const { lib } = library({ dlopen: () => ({}) });
  await lib.install();
  expect(await lib.load()).toEqual({
    ok: false,
    why: "The library loaded but isn't iroh.",
  });
  expect(lib.status()).toMatchObject({
    state: "failed",
    detail: "The library loaded but isn't iroh.",
  });
  expect(await lib.load()).toMatchObject({ ok: false });
});

test("published: the status with where the file comes from, or without it when unsupported", () => {
  const status = { state: "missing", detail: "d", version: "1.2.0" } as const;
  expect(publishedDirectNet(status, null)).toEqual(status);
  expect(
    publishedDirectNet(status, { pin: PIN, path: "/data/lib/x.node" }).manual,
  ).toEqual({
    url: irohTarballUrl(PIN),
    file: PIN.file,
    sha256: PIN.sha256,
    path: "/data/lib/x.node",
  });
});
