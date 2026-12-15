/**
 * STAND-IN for agent share-netlib's `library.ts`, kept only so this branch
 * compiles and its live test can load the bindings; the lead keeps
 * share-netlib's file, which has the same interface plus the pin table,
 * the sha256 check and the install. Nothing here checks a digest.
 */
import type * as Iroh from "@number0/iroh";

export type IrohBindings = typeof Iroh;

export type DirectNetStatus = {
  state: "unsupported" | "missing" | "installing" | "ready" | "failed";
  /** One plain sentence. */
  detail: string;
  version: string;
};

export type DirectNetLibrary = {
  status(): DirectNetStatus;
  /** Loads once; later calls return the same bindings. */
  load(): Promise<
    { ok: true; value: IrohBindings } | { ok: false; why: string }
  >;
  install(
    signal?: AbortSignal,
  ): Promise<{ ok: true } | { ok: false; why: string }>;
};

/** The library over this computer; the stand-in loads `HERDR_WORLD_IROH_LIB` only. */
export function systemDirectNetLibrary(
  _dataRoot: string,
  env: Record<string, string | undefined>,
): DirectNetLibrary {
  const path = env.HERDR_WORLD_IROH_LIB;
  let loaded: ReturnType<DirectNetLibrary["load"]> | null = null;
  const missing = "Direct connections aren't installed on this computer.";
  return {
    status: () => ({
      state: path ? "ready" : "missing",
      detail: path ? "Direct connections are ready." : missing,
      version: "1.2.0",
    }),
    load() {
      loaded ??= (async () => {
        if (!path) return { ok: false as const, why: missing };
        try {
          const module = { exports: {} as IrohBindings };
          process.dlopen(module, path);
          return { ok: true as const, value: module.exports };
        } catch {
          return { ok: false as const, why: "Direct connections didn't load." };
        }
      })();
      return loaded;
    },
    install: async () => ({ ok: false, why: missing }),
  };
}
