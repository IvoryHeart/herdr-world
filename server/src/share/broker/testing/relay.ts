/**
 * The container's end of a broker for tests (openspec share-world, D5): one
 * that speaks frames by hand, so a test can also say what no honest relay
 * would, and the real program the image carries, run here.
 */
import { readFileSync } from "node:fs";
import { startLoginProcess } from "../../login/process";
import type { ByteEnd } from "../../login/stream";
import {
  type BrokerFrame,
  brokerFrameReader,
  encodeFrame,
  type FrameKind,
  KIND,
} from "../frames";

const PROGRAM = readFileSync(
  new URL(
    "../../../../../containers/pair-box/model-relay.mjs.txt",
    import.meta.url,
  ),
  "utf8",
);

/**
 * The image's own relay, on this computer's loopback. Only Linux says which
 * account a loopback socket belongs to (`/proc/net/tcp`); elsewhere the
 * check reads every socket as the relay's own, and the live container tests
 * show the real one shutting the other account out.
 */
export const realRelay = (): ByteEnd =>
  startLoginProcess([
    process.execPath,
    "-e",
    process.platform === "linux"
      ? PROGRAM
      : PROGRAM.replace(
          "function accountOf(socket) {",
          "function accountOf(socket) {\n  if (socket) return me;",
        ),
  ]);

/** What a relay says once it listens: its port and its view's socket. */
export const READY = {
  port: 8080,
  view: "/tmp/pair-box-view-AbC123/view.sock",
};

export function handRelay() {
  const toWorld: Uint8Array[] = [];
  const answers: BrokerFrame[] = [];
  const decode = brokerFrameReader();
  const gone = Promise.withResolvers<void>();
  let wake = Promise.withResolvers<void>();
  let heard = Promise.withResolvers<void>();
  let stopped = false;
  const nudge = () => {
    wake.resolve();
    wake = Promise.withResolvers();
  };
  const end: ByteEnd = {
    async read() {
      while (!toWorld.length && !stopped) await wake.promise;
      return toWorld.shift() ?? null;
    },
    async write(bytes) {
      answers.push(...decode(bytes));
      heard.resolve();
      heard = Promise.withResolvers();
    },
    stop() {
      stopped = true;
      nudge();
      gone.resolve();
    },
    gone: gone.promise,
  };
  const raw = (bytes: Uint8Array) => {
    toWorld.push(bytes);
    nudge();
  };
  const say = (kind: FrameKind, id: number, payload?: Uint8Array | string) =>
    raw(
      encodeFrame(
        kind,
        id,
        typeof payload === "string" ? Buffer.from(payload) : payload,
      ),
    );
  return {
    end,
    raw,
    say,
    answers,
    stopped: () => stopped,
    ready: () => say(KIND.ready, 0, JSON.stringify(READY)),
    ask: (
      id: number,
      call: { method?: string; target?: string; headers?: string[][] },
    ) => say(KIND.head, id, JSON.stringify({ method: "POST", ...call })),
    /** Resolves with a request's whole answer, or with what cut it. */
    async answer(id: number) {
      for (;;) {
        const own = answers.filter((frame) => frame.id === id);
        const last = own.at(-1)?.kind;
        if (last === KIND.end || last === KIND.abort) {
          const head = own.find(({ kind }) => kind === KIND.head);
          const said = head ? JSON.parse(head.payload.toString()) : null;
          return {
            cut: last === KIND.abort,
            status: said?.status as number | undefined,
            headers: said?.headers as [string, string][] | undefined,
            body: Buffer.concat(
              own
                .filter(({ kind }) => kind === KIND.body)
                .map(({ payload }) => payload),
            ).toString(),
          };
        }
        await heard.promise;
      }
    },
    /** Resolves once the next frame arrives. */
    next: () => heard.promise,
  };
}
