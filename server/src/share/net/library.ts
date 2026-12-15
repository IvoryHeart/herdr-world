/**
 * The direct-connection library (openspec share-world, D18): iroh's native
 * file, which World never bundles. Production code only imports iroh's
 * types; at run time World loads the `.node` file with `process.dlopen` from
 * a path it controls, after checking the file's SHA-256 against the pin.
 *
 * Where the file comes from, first match wins:
 * 1. `HERDR_WORLD_IROH_LIB`, an explicit path (tests, and people who install
 *    it themselves);
 * 2. `<World data folder>/lib/iroh-<version>/<file>`.
 * Either way a file whose digest isn't the pin's is refused.
 *
 * `install` downloads the pinned npm tarball over HTTPS with byte caps,
 * checks its sha512, reads the one member in TypeScript, checks its sha256,
 * writes it to a private temporary file beside the target and renames it in.
 */

import { createHash, randomBytes } from "node:crypto";
import {
  closeSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeSync,
} from "node:fs";
import { join } from "node:path";
import type * as Iroh from "@number0/iroh";
import {
  DIRECT_NET_VERSION,
  type PublishedDirectNet,
} from "../../../../shared/shareNet";
import {
  IROH_LIB_FOLDER,
  type IrohPin,
  irohPin,
  irohTarballUrl,
  type Libc,
} from "./pins";
import { readTarballMember, TARBALL_LIMITS } from "./tarball";

/** @internal The direct route (share-direct) takes these from `load()`. */
export type IrohBindings = typeof Iroh;

export type DirectNetStatus = {
  state: "unsupported" | "missing" | "installing" | "ready" | "failed";
  /** One plain sentence. */
  detail: string;
  /** "1.2.0" */
  version: string;
};

export type DirectNetLibrary = {
  status(): DirectNetStatus;
  /** Loads once (sha256 checked first); later calls return the same bindings. */
  load(): Promise<
    { ok: true; value: IrohBindings } | { ok: false; why: string }
  >;
  install(
    signal?: AbortSignal,
  ): Promise<{ ok: true } | { ok: false; why: string }>;
};

/** @internal */
export type DirectNetPorts = {
  platform: string;
  arch: string;
  /** The C library on Linux; ignored elsewhere. */
  libc(): Libc;
  /** `HERDR_WORLD_IROH_LIB`, when set. */
  explicitPath?: string;
  /** World's data folder. */
  dataRoot: string;
  fetch(url: string, init: { signal?: AbortSignal }): Promise<Response>;
  /** Loads a native module and returns its exports. */
  dlopen(path: string): unknown;
  /** The status changed: World publishes again. */
  changed?(): void;
  /** @internal Tests replace the pin with synthetic bytes' digests. */
  pin?: IrohPin | null;
};

const SENTENCES = {
  unsupported: "Direct connections aren't available on this computer.",
  missing:
    "Direct connections need iroh's library, which World downloads once.",
  installing: "World is downloading the direct-connection library.",
  ready: "Direct connections are ready.",
  mismatch:
    "The direct-connection library on this computer isn't the one World expects, so World won't load it.",
  explicitMissing: "HERDR_WORLD_IROH_LIB names no file.",
  explicitInstall:
    "HERDR_WORLD_IROH_LIB names the library to use, so World doesn't install one.",
  unsafeDownload: "The download didn't stay on HTTPS.",
  tooLarge: "The download is larger than World accepts.",
  tarballDigest: "The download isn't the pinned release; World kept nothing.",
  fileDigest:
    "The library in the download isn't the pinned one; World kept nothing.",
  notIroh: "The library loaded but isn't iroh.",
} as const;

const plain = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const sha256Of = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

/** The library's status as World publishes it (`share_net`). */
export function publishedDirectNet(
  status: DirectNetStatus,
  manual: { pin: IrohPin; path: string } | null,
): PublishedDirectNet {
  return {
    ...status,
    ...(manual
      ? {
          manual: {
            url: irohTarballUrl(manual.pin),
            file: manual.pin.file,
            sha256: manual.pin.sha256,
            path: manual.path,
          },
        }
      : {}),
  };
}

/** A response body read whole, refused past `limit` bytes. */
async function boundedBody(response: Response, limit: number) {
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (declared > limit) throw new Error(SENTENCES.tooLarge);
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => undefined);
      throw new Error(SENTENCES.tooLarge);
    }
    parts.push(value);
  }
  const body = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    body.set(part, at);
    at += part.byteLength;
  }
  return body;
}

/** Write `bytes` to a private file beside `target`, then rename it in. */
function writePrivately(target: string, folder: string, bytes: Uint8Array) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const temporary = join(folder, `.iroh-${randomBytes(8).toString("hex")}.tmp`);
  try {
    const handle = openSync(temporary, "wx", 0o600);
    try {
      writeSync(handle, bytes);
      fsyncSync(handle);
    } finally {
      closeSync(handle);
    }
    renameSync(temporary, target);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

/** @internal Production builds it through `systemDirectNetLibrary`. */
export function createDirectNetLibrary(
  ports: DirectNetPorts,
): DirectNetLibrary {
  const pin =
    ports.pin === undefined
      ? irohPin(ports.platform, ports.arch, ports.libc())
      : ports.pin;
  const folder = join(ports.dataRoot, ...IROH_LIB_FOLDER.split("/"));
  const installed = pin ? join(folder, pin.file) : null;
  const path = ports.explicitPath || installed;
  let installing: Promise<{ ok: true } | { ok: false; why: string }> | null =
    null;
  /** Why the last install or load failed, until the file changes. */
  let failure: { why: string; key: string } | null = null;
  /** The file's last checked digest, by its size, change time and inode. */
  let checked: { key: string; matches: boolean } | null = null;
  let loading: ReturnType<DirectNetLibrary["load"]> | null = null;

  const status = (state: DirectNetStatus["state"], detail: string) => ({
    state,
    detail,
    version: DIRECT_NET_VERSION,
  });
  const keyOf = (file: string) => {
    try {
      const stat = statSync(file);
      return stat.isFile() ? `${stat.size}:${stat.mtimeMs}:${stat.ino}` : null;
    } catch {
      return null;
    }
  };
  /** Whether the file is the pinned one; hashed again only when it changed. */
  const matches = (file: string, key: string) => {
    if (checked?.key !== key)
      checked = {
        key,
        matches: sha256Of(readFileSync(file)) === pin?.sha256,
      };
    return checked.matches;
  };

  const current = (): DirectNetStatus => {
    if (!pin || !path) return status("unsupported", SENTENCES.unsupported);
    if (installing) return status("installing", SENTENCES.installing);
    const key = keyOf(path);
    if (!key) {
      if (failure?.key === "") return status("failed", failure.why);
      return ports.explicitPath
        ? status("failed", SENTENCES.explicitMissing)
        : status("missing", SENTENCES.missing);
    }
    try {
      if (!matches(path, key)) return status("failed", SENTENCES.mismatch);
    } catch (error) {
      return status("failed", plain(error));
    }
    if (failure?.key === key) return status("failed", failure.why);
    return status("ready", SENTENCES.ready);
  };

  async function download(signal?: AbortSignal) {
    if (!pin || !installed) throw new Error(SENTENCES.unsupported);
    const url = irohTarballUrl(pin);
    const response = await ports.fetch(url, signal ? { signal } : {});
    if (response.url && !response.url.startsWith("https://"))
      throw new Error(SENTENCES.unsafeDownload);
    if (!response.ok)
      throw new Error(`The download failed (HTTP ${response.status}).`);
    const tarball = await boundedBody(response, TARBALL_LIMITS.download);
    const integrity = `sha512-${createHash("sha512").update(tarball).digest("base64")}`;
    if (integrity !== pin.sha512) throw new Error(SENTENCES.tarballDigest);
    const file = readTarballMember(tarball, `package/${pin.file}`);
    if (sha256Of(file) !== pin.sha256) throw new Error(SENTENCES.fileDigest);
    signal?.throwIfAborted();
    writePrivately(installed, folder, file);
  }

  return {
    status: current,
    install(signal) {
      if (!pin)
        return Promise.resolve({ ok: false, why: SENTENCES.unsupported });
      if (ports.explicitPath)
        return Promise.resolve({ ok: false, why: SENTENCES.explicitInstall });
      if (current().state === "ready") return Promise.resolve({ ok: true });
      if (installing) return installing;
      const run = (async () => {
        try {
          await download(signal);
          failure = null;
          return { ok: true } as const;
        } catch (error) {
          const why = signal?.aborted
            ? "The download was stopped."
            : plain(error);
          failure = { why, key: keyOf(installed!) ?? "" };
          return { ok: false, why } as const;
        }
      })();
      installing = run;
      ports.changed?.();
      void run.then(() => {
        installing = null;
        ports.changed?.();
      });
      return run;
    },
    load() {
      if (loading) return loading;
      const attempt = (async () => {
        const now = current();
        if (now.state !== "ready" || !path)
          return { ok: false as const, why: now.detail };
        try {
          // Checked again from the bytes just read, not the cached digest.
          if (sha256Of(readFileSync(path)) !== pin!.sha256)
            return { ok: false as const, why: SENTENCES.mismatch };
          const value = ports.dlopen(path) as IrohBindings;
          if (typeof value?.Endpoint !== "function")
            throw new Error(SENTENCES.notIroh);
          return { ok: true as const, value };
        } catch (error) {
          failure = { why: plain(error), key: keyOf(path) ?? "" };
          ports.changed?.();
          return { ok: false as const, why: plain(error) };
        }
      })();
      loading = attempt;
      // Only a load that worked is kept; a failed one may be tried again.
      void attempt.then((result) => {
        if (!result.ok) loading = null;
      });
      return attempt;
    },
  };
}

/** `process.dlopen` as World uses it: the module's exports. */
function dlopenNative(path: string): unknown {
  const module = { exports: {} as unknown };
  process.dlopen(module, path);
  return module.exports;
}

/** Whether this Linux computer's C library is glibc or musl. */
export function detectLibc(platform: string): Libc {
  if (platform !== "linux") return null;
  const report = (
    process.report?.getReport?.() as
      | { header?: { glibcVersionRuntime?: string } }
      | undefined
  )?.header;
  if (report?.glibcVersionRuntime) return "gnu";
  try {
    return readFileSync("/usr/bin/ldd", "utf8").includes("musl")
      ? "musl"
      : "gnu";
  } catch {
    return null;
  }
}

/** The library over this computer and World's data folder. */
export function systemDirectNetLibrary(
  dataRoot: string,
  env: Record<string, string | undefined>,
  changed?: () => void,
): DirectNetLibrary {
  return createDirectNetLibrary({
    platform: process.platform,
    arch: process.arch,
    libc: () => detectLibc(process.platform),
    ...(env.HERDR_WORLD_IROH_LIB
      ? { explicitPath: env.HERDR_WORLD_IROH_LIB }
      : {}),
    dataRoot,
    fetch: (url, init) => fetch(url, { ...init, redirect: "follow" }),
    dlopen: dlopenNative,
    ...(changed ? { changed } : {}),
  });
}

/** Where World looks for the file here, with its pin; null when unsupported. */
export function directNetManual(
  platform: string,
  arch: string,
  libc: Libc,
  dataRoot: string,
) {
  const pin = irohPin(platform, arch, libc);
  return pin
    ? { pin, path: join(dataRoot, ...IROH_LIB_FOLDER.split("/"), pin.file) }
    : null;
}
