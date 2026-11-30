import { HerdrSetupCard } from "../../components/HerdrSetupCard";
import type { WorldObject } from "../../world/worldObject";

/** @internal
 * Offer local Herdr setup on Town only when the default connection has failed
 * and nothing is ready. A failing local socket keeps its error through
 * error → reconnecting; a normal start or an explicit disconnect has none.
 */
export function localHerdrSetupOffer(world: WorldObject) {
  const local = world.hosts.find((host) => host.connection.isDefault);
  return (
    !!local &&
    local.connection.state !== "ready" &&
    !!local.connection.error &&
    !world.hosts.some((host) => host.connection.state === "ready")
  );
}

export function TownHerdrSetupOffer({
  world,
  aggregate = world,
}: {
  world: WorldObject;
  aggregate?: WorldObject;
}) {
  // Hosts changes presentation, never whether any runtime is already ready.
  const offered = localHerdrSetupOffer(aggregate);
  if (!offered) return null;
  const local = aggregate.hosts.find((host) => host.connection.isDefault)!;
  return (
    <div className="town-herdr-setup">
      {/* The Town Master's greeting waits while the card is up (#935). */}
      <HerdrSetupCard key={local.connection.connectionId} holdGreeting />
    </div>
  );
}
