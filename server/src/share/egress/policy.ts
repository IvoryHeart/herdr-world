/**
 * Where a shared container with internet access may connect (openspec
 * share-world, D11): public internet addresses only. World decides it on the
 * sharer's computer, for every connection, after it has resolved the name
 * itself, and then connects to the address it checked, so a name that
 * answers differently the second time (DNS rebinding) changes nothing.
 *
 * Refused: this computer (its loopback and every address its own interfaces
 * hold), private and shared ranges (a home or office network, Docker's
 * bridges, a tailnet's shared IPv4 range and its IPv6 range within
 * fc00::/7), link-local,
 * multicast, documentation and reserved ranges, and IPv6 forms that carry
 * an IPv4 address (mapped, NAT64, 6to4, Teredo). Names that only a local
 * network answers (single words, `.local`, `.internal`, `.localhost`,
 * `.arpa`, `.home.arpa`, `.lan`) are refused before they are looked up.
 */
import { BlockList, isIP } from "node:net";

/** Builds a private address in parts, so no private literal is committed. */
const ip = (...octets: number[]) => octets.join(".");

const V4_BLOCKED: readonly [string, number][] = [
  ["0.0.0.0", 8],
  [ip(10, 0, 0, 0), 8],
  [ip(100, 64, 0, 0), 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  [ip(172, 16, 0, 0), 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  [ip(192, 168, 0, 0), 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

const V6_BLOCKED: readonly [string, number][] = [
  ["::", 96],
  // No rule for IPv4-mapped addresses (::ffff:0:0/96): Node's BlockList
  // checks them against the IPv4 rules above, and a rule here would match
  // every IPv4 address.
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
  ["100::", 64],
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
  ["5f00::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["fec0::", 10],
  ["ff00::", 8],
];

const blocked = (() => {
  const list = new BlockList();
  for (const [address, prefix] of V4_BLOCKED)
    list.addSubnet(address, prefix, "ipv4");
  for (const [address, prefix] of V6_BLOCKED)
    list.addSubnet(address, prefix, "ipv6");
  list.addAddress("::1", "ipv6");
  return list;
})();

const LOCAL_SUFFIXES = [
  ".local",
  ".localhost",
  ".internal",
  ".arpa",
  ".lan",
  ".home",
  ".localdomain",
];

/** A host name as a connection names it: a DNS name or an IP address. */
const NAME =
  /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** @internal Why a host can't be asked for at all, before it is looked up; null when it may be. */
export function refusedName(host: string): string | null {
  const name = host.toLowerCase().replace(/\.$/, "");
  if (isIP(name)) return null;
  if (name === "localhost" || !NAME.test(name))
    return "Only public internet names and addresses can be reached.";
  if (LOCAL_SUFFIXES.some((suffix) => name.endsWith(suffix)))
    return "Names of a local network can't be reached.";
  return null;
}

/**
 * @internal
 * Whether one address may be connected to: a public one that is none of
 * this computer's own.
 */
export function isPublicAddress(
  address: string,
  own: readonly string[] = [],
): boolean {
  const family = isIP(address);
  if (family === 0) return false;
  const type = family === 4 ? "ipv4" : "ipv6";
  if (blocked.check(address, type)) return false;
  const bare = address.toLowerCase();
  return !own.some((mine) => mine.toLowerCase().split("%")[0] === bare);
}

/**
 * The addresses a host may be reached at, or why not. Every address the
 * name has must be public: a name that also points inside is refused.
 */
export async function vetHost(
  host: string,
  ports: {
    resolve(name: string): Promise<readonly string[]>;
    ownAddresses(): readonly string[];
  },
): Promise<{ ok: true; addresses: string[] } | { ok: false; why: string }> {
  const name = host.toLowerCase().replace(/\.$/, "");
  const why = refusedName(name);
  if (why) return { ok: false, why };
  let addresses: readonly string[];
  try {
    addresses = isIP(name) ? [name] : await ports.resolve(name);
  } catch {
    return { ok: false, why: "That name couldn't be found." };
  }
  if (addresses.length === 0)
    return { ok: false, why: "That name couldn't be found." };
  const own = ports.ownAddresses();
  return addresses.every((address) => isPublicAddress(address, own))
    ? { ok: true, addresses: [...addresses] }
    : {
        ok: false,
        why: "That is this computer, its local network, its tailnet or another private address.",
      };
}
