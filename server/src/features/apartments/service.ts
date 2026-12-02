import {
  type ApartmentBlocksQuery,
  apartmentBlocks,
  apartmentCounts,
  apartmentDays,
  type WorldApartmentCounts,
} from "../../../../shared/apartmentBlocks";
import type {
  ApartmentAppearance,
  ApartmentLink,
} from "../../../../shared/apartments";
import type { AppearanceDocument } from "../../../../shared/appearance";
import {
  type RelationsDocument,
  terminalKey,
} from "../../../../shared/relations";
import { resolveWorldAppearance } from "../../../../shared/worldAppearance";
import type { WorldSourcesSnapshot } from "../../../../shared/worldSources";
import type { AgentSessionFileAccess } from "../../agent/session-file-access";
import type { ApartmentsPort } from "../../storage/apartments";
import type { AgentRecord } from "../../world/agent-resolver";
import { ApartmentCensus } from "../../world/apartment-census";
import { readApartmentHistory } from "../../world/apartment-history";
import {
  type ApartmentHost,
  type ApartmentPane,
  type ApartmentTenant,
  WorldApartments,
} from "../../world/apartments";
import type { Complete, Fresh } from "../../world/snapshot-observers";
import type { ProfilesDocument } from "../../agent/profile-store";
import { appearanceInputs } from "../../service/world-appearance";

type Status = { id: string; label: string };
type Manager<Lease> = {
  has(id: string): boolean;
  list(): Status[];
  readyRuntimeLease(id: string): Lease | null | undefined;
};
type TuiLease = { runtime: { agentSessionFiles: AgentSessionFileAccess } };
type CoreLease = object;
type CoreHost = {
  agentSessionFiles: AgentSessionFileAccess;
  /** Chat's sessions for this host (herdr-core/agent-sessions.ts). */
  agentSessions(): {
    knownSession(
      address: string,
      agent: string,
    ): Promise<{ id: string | null; holder: string } | null>;
  };
};

/**
 * Apartments' composition: the tracker (world/apartments.ts) with the
 * host labels, linked work, transcript files and core launch sessions it
 * reads from the rest of the service.
 */
export function createApartmentsService<Core extends CoreLease>(deps: {
  port: ApartmentsPort | undefined;
  now(): number;
  tui(): Manager<TuiLease>;
  core(): {
    manager: Manager<Core>;
    hostRuntime(lease: Core): CoreHost;
  } | null;
  sources?(): WorldSourcesSnapshot | null;
  /** The saved avatars, colours and spawn claims (Board's document). */
  board?(): {
    get(): AppearanceDocument & { relations?: RelationsDocument };
  };
  /** The agent profiles World launches from, and their assignment. */
  profiles?(): { get(): Pick<ProfilesDocument, "profiles" | "assignments"> };
  /** World's agents: each one's own colour, look and status (8.2). */
  agents?(): readonly Pick<
    AgentRecord,
    | "id"
    | "seat"
    | "appearance"
    | "conversation"
    | "ended_at"
    | "harness"
    | "folder"
    | "name"
  >[];
  publish(revision: number): void;
  log(message: string): void;
}) {
  const coreLease = (id: string) => {
    const core = deps.core();
    return core?.manager.has(id)
      ? { core, lease: core.manager.readyRuntimeLease(id) ?? null }
      : null;
  };
  /** The host's transcript files, while it is connected. */
  const files = (connectionId: string): AgentSessionFileAccess | null => {
    const tui = deps.tui();
    if (tui.has(connectionId))
      return (
        tui.readyRuntimeLease(connectionId)?.runtime.agentSessionFiles ?? null
      );
    const found = coreLease(connectionId);
    return found?.lease
      ? found.core.hostRuntime(found.lease).agentSessionFiles
      : null;
  };
  const links = (tenant: ApartmentTenant): ApartmentLink[] => {
    const snapshot = deps.sources?.();
    if (!snapshot) return [];
    const items = new Map(snapshot.items.map((item) => [item.key, item]));
    const found: ApartmentLink[] = [];
    for (const link of snapshot.links) {
      if (
        link.connectionId !== tenant.connection_id ||
        link.generation !== tenant.generation ||
        link.paneId !== tenant.pane_id
      )
        continue;
      const item = items.get(link.itemKey);
      if (!item || item.kind === "ticket" || !item.number) continue;
      found.push({
        kind: item.kind === "pull_request" ? "pr" : "issue",
        number: item.number,
        ...(item.repo ? { repo: item.repo } : {}),
        ...(/^https:\/\//.test(item.url) ? { url: item.url } : {}),
        ...(item.title ? { title: item.title } : {}),
      });
    }
    return found;
  };
  /**
   * A host's live agents' colour and look: World's one resolver
   * (shared/worldAppearance.ts) over this observation, so a resident keeps
   * the values every view showed for it.
   */
  const appearance = (connectionId: string, host: ApartmentHost) => {
    const board = deps.board?.().get();
    if (!board) return null;
    const tabs = new Map<string, Record<string, unknown>>();
    for (const pane of host.panes)
      if (pane.tab_id)
        tabs.set(pane.tab_id, {
          tab_id: pane.tab_id,
          workspace_id: pane.workspace_id,
        });
    const resolved = resolveWorldAppearance(
      appearanceInputs(
        board,
        deps.profiles?.().get() ?? null,
        deps.agents?.() ?? [],
      ),
      [
        {
          connection_id: connectionId,
          generation: host.generation,
          snapshot: {
            workspaces: [...host.workspace_ids].map((workspace_id) => ({
              workspace_id,
            })),
            tabs: [...tabs.values()],
            panes: host.panes.map((pane) => ({ ...pane })),
          },
        },
      ],
    );
    return (pane: ApartmentPane): ApartmentAppearance => {
      const found =
        resolved.terminals[
          terminalKey({
            connection_id: connectionId,
            terminal_id: pane.terminal_id,
          })
        ];
      return {
        profile_id: found?.profile_id ?? pane.profile_id,
        look: found?.look ?? null,
        color: found?.colour ?? null,
      };
    };
  };
  const host = (
    id: string,
  ): { label: string; runtime: "herdr" | "herdr-core" } => {
    const tui = deps.tui();
    if (tui.has(id))
      return {
        label: tui.list().find((status) => status.id === id)?.label ?? id,
        runtime: "herdr",
      };
    const core = deps.core();
    return {
      label:
        core?.manager.list().find((status) => status.id === id)?.label ?? id,
      runtime: "herdr-core",
    };
  };
  const apartments = new WorldApartments({
    port: deps.port,
    now: deps.now,
    host,
    // The session Chat knows for a live core agent: a linked Codex session,
    // Claude's process record or the launch arguments. Herdr (TUI) rows
    // carry their own.
    session: async (connectionId, terminalId, harness) => {
      const found = coreLease(connectionId);
      if (!found?.lease) return null;
      return found.core
        .hostRuntime(found.lease)
        .agentSessions()
        .knownSession(terminalId, harness);
    },
    appearance,
    links,
    lastReport: async (tenant) => {
      const access = tenant.session_id ? files(tenant.connection_id) : null;
      if (!access) return null;
      return (
        await readApartmentHistory(
          {
            harness: tenant.harness,
            session_id: tenant.session_id,
            cwd: tenant.cwd,
          },
          access,
        )
      ).report;
    },
    profiles: () => deps.profiles?.().get().profiles ?? [],
    agents: () => deps.agents?.() ?? [],
    publish: deps.publish,
    log: deps.log,
  });
  // Agents away since before this start keep the room and tab they left.
  apartments.agentsChanged();
  // Every agent not running now, from the histories each host keeps.
  const census = deps.port
    ? new ApartmentCensus({
        files,
        host,
        residents: () => deps.port?.list() ?? [],
        live: () => apartments.liveSessions(),
        found: (residents) => apartments.found(residents),
        now: deps.now,
        // The counts in `world.snapshot` say whether it is still reading.
        readingChanged: () => deps.publish(apartments.listed),
        log: deps.log,
      })
    : null;

  /** The counts as last published, by list revision and today's day. */
  let counted: { key: string; counts: WorldApartmentCounts } | null = null;

  return {
    apartments,
    census,
    /**
     * Resident counts by harness for `world.snapshot` (town-apartments-blocks
     * D8); null without World storage. Counted again only when the list or
     * the service's day changed.
     */
    counts(): WorldApartmentCounts | null {
      if (!apartments.available) return null;
      const now = deps.now();
      const reading = census?.reading() ?? false;
      const key = `${apartments.listed} ${apartmentDays(now).today} ${reading}`;
      if (counted?.key !== key)
        counted = {
          key,
          counts: {
            ...apartmentCounts(apartments.list().residents, now),
            // A first census still reading a long history (D8).
            ...(reading ? { reading: true as const } : {}),
          },
        };
      return counted.counts;
    },
    /** A floors, directory or day query on the listed residents (D8). */
    blocks(query: ApartmentBlocksQuery) {
      const listed = apartments.list();
      return apartmentBlocks(
        listed.residents,
        query,
        deps.now(),
        listed.revision,
      );
    },
    /** A snapshot's fresh observer that also tells Apartments who is at a desk. */
    fresh(observer: Fresh): Fresh {
      return (...args) => {
        observer(...args);
        apartments.fresh(...args);
        census?.request(args[0]);
      };
    },
    /** Before World's storage closes: no more census or move-ins. */
    async stop() {
      await census?.stop();
      await apartments.stop();
    },
    /** A complete pane list's observer that also moves ended agents out. */
    complete(observer: Complete): Complete {
      return (connectionId, generation, panes, readAt) => {
        observer(connectionId, generation, panes, readAt);
        apartments.complete(connectionId, generation, panes);
      };
    },
    /** A resident's conversation, read from its host while it is connected. */
    async history(id: string) {
      const resident = apartments.get(id);
      if (!resident) throw new Error("That resident has moved out.");
      const access = files(resident.connection_id);
      if (!access)
        return {
          status: "unavailable" as const,
          detail: `Connect ${resident.connection_label} to read this agent's history.`,
          messages: [],
          truncated: false,
          report: resident.last_report,
        };
      const history = await readApartmentHistory(resident, access);
      return { ...history, report: history.report ?? resident.last_report };
    },
  };
}
export type ApartmentsService = ReturnType<typeof createApartmentsService>;

/**
 * The Apartments service, republishing World after each change: its counts
 * are in `world.snapshot` (town-apartments-blocks D8).
 */
export const republishingApartmentsService =
  (republish: () => void): typeof createApartmentsService =>
  (deps) =>
    createApartmentsService({
      ...deps,
      publish(revision) {
        deps.publish(revision);
        republish();
      },
    });
