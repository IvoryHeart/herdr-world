/**
 * A fake host answers a `world.act` request as World's action route does
 * (openspec world-one-object 14.1): it runs the action the request names,
 * with that action's parameters, and refuses an action that names no
 * target. Every other call runs as sent.
 */
import { actedVerb, missingActionTarget } from "../../../shared/worldActions";

export function hostRuns(
  method: string,
  params?: Record<string, unknown>,
): { method: string; params: Record<string, unknown> } {
  const acted = actedVerb(method, params);
  if (!acted) return { method, params: params ?? {} };
  const inner = (params?.params ?? {}) as Record<string, unknown>;
  const missing = missingActionTarget(acted, inner);
  if (missing) throw new Error(missing);
  return { method: acted, params: inner };
}

/** Wrap a fake host's `call` so it runs actions as World's route does. */
export function actingHost<
  F extends (method: string, params?: any, ...rest: any[]) => any,
>(call: F): F {
  return ((
    method: string,
    params?: Record<string, unknown>,
    ...rest: any[]
  ) => {
    const run = hostRuns(method, params);
    return call(run.method, run.params, ...rest);
  }) as F;
}
