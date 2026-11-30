/**
 * A fake host answers a `world.act` request as World's action route does
 * (openspec world-one-object 14.1): it runs the action the request names,
 * with that action's parameters. Every other call runs as sent.
 */
import { actedVerb } from "../../../shared/worldActions";

export function hostRuns(
  method: string,
  params?: Record<string, unknown>,
): { method: string; params: Record<string, unknown> } {
  const acted = actedVerb(method, params);
  return acted
    ? {
        method: acted,
        params: (params?.params ?? {}) as Record<string, unknown>,
      }
    : { method, params: params ?? {} };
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
