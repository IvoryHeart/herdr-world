/**
 * What World lets through for a run in a shared container, and what it
 * changes on the way (openspec share-world, D5). The harness's adapter says
 * which calls a run needs (`ModelAccess`); this module compares a request
 * with them, exactly, and knows no harness. Pure: no network, file or clock.
 */
import { timingSafeEqual } from "node:crypto";
import type { ModelAccess, SharedRunToken } from "../harness/types";

/** A request as the container's relay describes it. */
export type AskedCall = {
  method: string;
  target: string;
  headers: [name: string, value: string][];
};

const isPair = (value: unknown): value is [string, string] =>
  Array.isArray(value) &&
  value.length === 2 &&
  value.every((part) => typeof part === "string");

/** A request's description, or null when it isn't one. */
export function parseAskedCall(payload: Buffer): AskedCall | null {
  try {
    const { method, target, headers } = JSON.parse(payload.toString()) ?? {};
    return typeof method === "string" &&
      typeof target === "string" &&
      Array.isArray(headers) &&
      headers.every(isPair)
      ? { method, target, headers }
      : null;
  } catch {
    return null;
  }
}

const sameText = (left: string, right: string) => {
  const [a, b] = [Buffer.from(left), Buffer.from(right)];
  return a.length === b.length && timingSafeEqual(a, b);
};

/** Whether the request carries this run's own placeholder, once. */
export function carriesPlaceholder(
  access: ModelAccess,
  kind: SharedRunToken["kind"],
  placeholder: string,
  call: AskedCall,
): boolean {
  const { name, prefix } = access.credentialHeader[kind];
  const given = call.headers.filter(([each]) => each.toLowerCase() === name);
  return (
    given.length === 1 && sameText(given[0]?.[1] ?? "", prefix + placeholder)
  );
}

/** Whether the adapter lists exactly this call; nothing is normalised. */
export const isListedCall = (access: ModelAccess, call: AskedCall): boolean =>
  access.calls.some(
    ({ method, target }) => method === call.method && target === call.target,
  );

/** A listed name; one ending in `*` stands for every name it begins. */
const listed = (names: readonly string[], name: string) =>
  names.some((each) =>
    each.endsWith("*") ? name.startsWith(each.slice(0, -1)) : each === name,
  );

/** Whether the run may ask for that model (`ModelAccess.meter.models`). */
export const isAllowedModel = (access: ModelAccess, model: string): boolean =>
  listed(access.meter.models, model);

/**
 * The headers World sends: the listed ones, then the real credential. The
 * placeholder never goes out, because no adapter may list its header.
 */
export function outgoingHeaders(
  access: ModelAccess,
  token: SharedRunToken,
  call: AskedCall,
): Headers {
  const credentials = Object.values(access.credentialHeader);
  const headers = new Headers();
  for (const [given, value] of call.headers) {
    const name = given.toLowerCase();
    if (
      listed(access.requestHeaders, name) &&
      !credentials.some((each) => each.name === name)
    )
      headers.append(name, value);
  }
  // World reads the answer as it is, to keep the credential out of it.
  headers.set("accept-encoding", "identity");
  const { name, prefix } = access.credentialHeader[token.kind];
  headers.set(name, prefix + token.value);
  return headers;
}

/** The answer's listed headers, without any that holds the credential. */
export const incomingHeaders = (
  access: ModelAccess,
  token: SharedRunToken,
  headers: Headers,
): [string, string][] =>
  [...headers].filter(
    ([name, value]) =>
      listed(access.responseHeaders, name) && !value.includes(token.value),
  );
