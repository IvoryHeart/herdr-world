import { parseApartmentBlocksQuery } from "../../../../shared/apartmentBlocks";
import { parseApartmentPageQuery } from "../../../../shared/apartmentPages";
import type { FeatureRpcHandler } from "../contract";
import type { ApartmentsService } from "./service";

/**
 * Apartments (world.apartments.*): finished agents' records. Reading the
 * list, a query's floors or a resident's history never acts on a host; evicting removes
 * records only. Resuming is a launch (world.launch with `resume_resident`),
 * qualified by that launch's own connection and generation.
 */
export async function handleApartmentsRpc(
  rpc: Parameters<FeatureRpcHandler>[0],
  service: ApartmentsService | undefined,
): Promise<void> {
  const { id, method, params, sendReply, sendError } = rpc;
  const p = (params ?? {}) as Record<string, unknown>;
  const reply = (result: unknown) => {
    sendReply({ id, result }, "world-apartments");
  };
  try {
    if (!service?.apartments.available)
      throw new Error("Apartments need World storage");
    const { apartments } = service;
    if (method === "world.apartments.list") {
      // With a query: floors, a directory page or a day's list
      // (town-apartments-blocks D8). Otherwise a page: a search, an open
      // card's residents, the away agents' or the sign's arrivals; without
      // one, the newest page. Never every resident, nor a reply past
      // APARTMENT_PAGE_BYTES of residents (#1740).
      const query = parseApartmentBlocksQuery(p.query);
      if (query) return reply(service.blocks(query));
      return reply(service.page(parseApartmentPageQuery(p.page) ?? {}));
    }
    if (method === "world.apartments.history")
      return reply(await service.history(String(p.id ?? "")));
    if (method === "world.apartments.evict")
      // The revision only: each view asks again for the page it shows.
      return reply(
        await apartments.evict(
          Array.isArray(p.ids) ? p.ids.map((item) => String(item)) : [],
        ),
      );
    throw new Error("unknown apartments operation");
  } catch (error) {
    sendError("world-apartments-error", error);
  }
}
