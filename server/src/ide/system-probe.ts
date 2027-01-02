import type { IdeProbe } from "./instance-types";
import { IDE_TOKEN_COOKIE, ideBasePath } from "./proxy";

/** Asks a server's base page over its private socket (instances.ts). */
export const systemIdeProbe: IdeProbe = async (upstream) => {
  try {
    const response = await fetch(
      `http://localhost${upstream.stripsBasePath ? "/" : `${ideBasePath(upstream.instanceId)}/`}`,
      {
        unix: upstream.socketPath,
        headers: upstream.token
          ? { cookie: `${IDE_TOKEN_COOKIE}=${upstream.token}` }
          : {},
        redirect: "manual",
        signal: AbortSignal.timeout(5_000),
      } as RequestInit,
    );
    await response.body?.cancel();
    return response.status;
  } catch {
    return null;
  }
};
