// The one read most of the window shares: `ls`, as buildings, rooms and people.
import { hc } from "herdr";
import { clock } from "./clock.js";
import { list } from "./colours.js";
import { changed, feed, got, state } from "./feeds.js";
import { coreNames, office } from "./office-model.js";

/** A World too old for this view names no arrangement of its town. */
const lsReply = (reply) =>
  [
    reply.result?.groups,
    reply.result?.town?.rows,
    reply.result?.town?.buildings,
  ].every(Array.isArray);
export const LS = feed(["ls", "--json"], 10_000, lsReply);

let cores = {};
let askedAt = 0;
/** Which machine each herdr-core is, asked again as machines come and go. */
export function readCores(cx) {
  if (state.example || clock.now() - askedAt < 60_000) return;
  askedAt = clock.now();
  cx.spawn(async () => {
    const [status, machines] = await Promise.all([
      hc(["server", "status", "--json"]).catch(() => null),
      hc(["machine", "ls", "--json"]).catch(() => null),
    ]);
    cores = coreNames(status?.stdout, machines?.stdout);
    made = null;
    changed();
  });
}

/**
 * This Herdr's name for the machine a connection's host is ("" for this
 * computer), or null when it is not connected to it.
 */
export function coreOf(connection) {
  const known = list(hostOf(connection)?.aliases).find((id) => id in cores);
  return known === undefined ? null : cores[known];
}

let made = null;
/** World's answer as the Office draws it; null before the first one. */
export function town() {
  const { reply } = got(LS);
  if (!reply) return null;
  if (made?.reply !== reply)
    made = {
      reply,
      view: office(reply.result, cores),
    };
  return made.view;
}

/** How World arranges its town (`ls`); null before the first answer. */
export const townPlan = () => got(LS).reply?.result?.town ?? null;

/** World's one name and colour for each harness. */
export function harness(id) {
  const known = got(LS).reply?.result?.harnesses?.[id];
  return { name: known?.name ?? id ?? "", colour: known?.colour ?? "#8f9ab8" };
}

/** World's name for a room, by its connection and id. */
export const roomName = (connection, id) =>
  town()
    ?.hosts.flatMap((host) => host.rooms)
    .find((room) => room.connection === connection && room.id === id)?.name;

/**
 * One answer for each host, from rows of several connections: the connection
 * World shows that host's `place` from, else its first row.
 */
export function onePerHost(place, rows, connectionOf) {
  const taken = new Map();
  for (const row of rows) {
    const connection = connectionOf(row);
    const group = hostOf(connection);
    const key = group?.key ?? connection;
    const chosen = list(group?.sections).find(
      (one) => one.place === place,
    )?.connection_id;
    if (!taken.has(key) || connection === chosen) taken.set(key, row);
  }
  return [...taken.values()];
}

/** The host a connection is on, as World published it. */
const hostOf = (connection) =>
  list(got(LS).reply?.result?.groups).find((group) =>
    list(group.runtimes).some((one) => one.connection_id === connection),
  );
/** Two hosts may share a name, never a key. */
export const hostKey = (connection) => hostOf(connection)?.key ?? connection;
/** World's label for the host a connection is on. */
export const hostName = (connection) => hostOf(connection)?.label ?? "";
