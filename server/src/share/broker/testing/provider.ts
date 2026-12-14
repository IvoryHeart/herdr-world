/**
 * A stand-in for a model's provider (openspec share-world, D5): a real HTTP
 * server on loopback that answers the messages call the way the provider
 * documents it, streamed or whole, and keeps what it was sent. `send` takes
 * the place of World's own call, and sends only what is meant for `origin`.
 */
import type { SendModelCall } from "../broker";

type Seen = { method: string; target: string; headers: Headers; body: string };

const event = (type: string, data: Record<string, unknown>) =>
  `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;

/** Each text as soon as there is one. */
const streamed = (texts: AsyncGenerator<string>) =>
  new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await texts.next();
      if (next.done) controller.close();
      else controller.enqueue(Buffer.from(next.value));
    },
  });

export function fakeProvider(origin: string) {
  const seen: Seen[] = [];
  const state = {
    /** The text each answer holds. */
    text: "hello from the stand-in",
    /** Awaited after a streamed answer began and before it goes on. */
    hold: async () => {},
  };
  const message = (model: unknown, content: unknown[]) => ({
    id: "msg_synthetic",
    type: "message",
    role: "assistant",
    model,
    content,
    stop_reason: content.length ? "end_turn" : null,
    stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 },
  });
  async function* stream(model: unknown) {
    yield event("message_start", { message: message(model, []) });
    yield event("content_block_start", {
      index: 0,
      content_block: { type: "text", text: "" },
    });
    await state.hold();
    yield event("content_block_delta", {
      index: 0,
      delta: { type: "text_delta", text: state.text },
    });
    yield event("content_block_stop", { index: 0 });
    yield event("message_delta", {
      delta: { stop_reason: "end_turn", stop_sequence: null },
      usage: { output_tokens: 3 },
    });
    yield event("message_stop", {});
  }
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    idleTimeout: 0,
    async fetch(request) {
      const url = new URL(request.url);
      const asked = {
        method: request.method,
        target: url.pathname + url.search,
        headers: request.headers,
        body: await request.text(),
      };
      seen.push(asked);
      const { model, stream: live } = JSON.parse(asked.body);
      return live
        ? new Response(streamed(stream(model)), {
            headers: { "content-type": "text/event-stream" },
          })
        : Response.json(message(model, [{ type: "text", text: state.text }]));
    },
  });
  const send: SendModelCall = (url, request) => {
    if (new URL(url).origin !== origin)
      throw new Error("a model call went to another address");
    return fetch(url.replace(origin, server.url.origin), {
      ...request,
      redirect: "manual",
    });
  };
  return { seen, state, send, stop: () => server.stop(true) };
}
