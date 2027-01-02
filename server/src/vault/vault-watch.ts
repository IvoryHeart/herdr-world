import { statSync } from "node:fs";
import { join, resolve } from "node:path";
import type { VaultStatus } from "../../../shared/worldVault";
import type { DataPaths } from "../config/data-paths";
import type { Scheduler } from "../service/ports";
import { sourceVault } from "../sources/secrets";
import { onVaultChange, type Vault } from "./vault";

/**
 * How often World looks at the vault's files again while a browser is
 * connected: a write by another World process (the CLI rotating the sign-in
 * recovery key) reaches every view within this.
 * @internal
 */
export const VAULT_WATCH_MS = 5_000;
/** While its keychain is locked, World asks it again every this many looks. */
const LOCKED_LOOKS = 12;

/** World's data paths a vault watch reads. */
export type VaultPaths = Pick<
  DataPaths,
  "root" | "sourceSecrets" | "sessionSecret" | "webPush"
>;

/**
 * The vault of the World using `paths`, and every file whose change can
 * change its status: the vault, its key file and the older files it moves in.
 */
export function vaultFiles(paths: VaultPaths) {
  return {
    vault: sourceVault(paths.sourceSecrets),
    path: join(paths.root, "vault.json"),
    files: [
      join(paths.root, "vault.json"),
      join(paths.root, "vault.key"),
      join(paths.root, "auth-token"),
      paths.sourceSecrets,
      paths.sessionSecret,
      paths.webPush,
    ],
  };
}

const UNAVAILABLE: VaultStatus = {
  backend: "file",
  label: "Encrypted file on this computer",
  state: "unreadable",
  detail: "World can't read its vault right now.",
  secrets: [],
};

/**
 * World's vault as World publishes it (`world.snapshot` `vault`, openspec
 * world-vault): read once when first published, again at once after a write
 * in this process, and while a browser is connected whenever one of its
 * files (the vault, its key file and the older files it moves in) changed.
 * A locked keychain is asked again now and then, never on every look. Only a
 * changed status advances World's revision.
 */
export class VaultWatch {
  private status: VaultStatus | null = null;
  private text = "";
  private signature = "";
  private looks = 0;
  private timer: { cancel(): void } | undefined;
  private stopped = false;
  private readonly offChange: () => void;

  constructor(
    private readonly deps: {
      scheduler: Scheduler;
      /** True while at least one browser is connected. */
      watching(): boolean;
      vault: Pick<Vault, "status">;
      /** `vault.json`; a write to it in this process is read at once. */
      path: string;
      /** Every file whose change can change the status. */
      files: readonly string[];
      /** The published status changed: advance World's revision. */
      publish(): void;
    },
  ) {
    const path = resolve(deps.path);
    this.offChange = onVaultChange((changed) => {
      if (resolve(changed) === path) this.soon();
    });
  }

  /** The status as World last read it. */
  published(): VaultStatus {
    if (!this.status) this.read();
    return this.status!;
  }

  /** Start or stop with the browser count. */
  reconcile(): void {
    if (this.stopped) return;
    if (!this.deps.watching()) {
      this.timer?.cancel();
      this.timer = undefined;
      return;
    }
    if (!this.timer) this.schedule(VAULT_WATCH_MS, false);
  }

  stop(): void {
    this.stopped = true;
    this.offChange();
    this.timer?.cancel();
    this.timer = undefined;
  }

  /** After this process wrote: once the write's own steps have finished. */
  private soon() {
    if (this.stopped || !this.status) return;
    this.timer?.cancel();
    this.schedule(0, true);
  }

  private schedule(delay: number, force: boolean) {
    const timer = this.deps.scheduler.schedule(() => {
      if (this.timer === timer) this.timer = undefined;
      this.look(force);
    }, delay);
    timer.unref?.();
    this.timer = timer;
  }

  private look(force: boolean) {
    if (this.stopped) return;
    this.looks++;
    const locked = this.status?.state === "locked";
    if (
      force ||
      this.sign() !== this.signature ||
      (locked && this.looks % LOCKED_LOOKS === 0)
    ) {
      if (this.read()) this.deps.publish();
    }
    this.reconcile();
  }

  /** Read the status; true when it differs from the one published. */
  private read(): boolean {
    this.signature = this.sign();
    let next: VaultStatus;
    try {
      next = this.deps.vault.status();
    } catch {
      next = UNAVAILABLE;
    }
    const text = JSON.stringify(next);
    const changed = this.status !== null && text !== this.text;
    this.status = next;
    this.text = text;
    return changed;
  }

  private sign(): string {
    return this.deps.files
      .map((file) => {
        try {
          const stat = statSync(file);
          return `${stat.ino}:${stat.size}:${stat.mtimeMs}`;
        } catch {
          return "-";
        }
      })
      .join("|");
  }
}
