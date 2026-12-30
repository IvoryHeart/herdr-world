import { expect, test } from "bun:test";
import { localWorldRequest } from "./local-world";

const fail = (error: Error) => async () => {
  throw error;
};

function bunError(message: string, code?: string) {
  const error = new TypeError(message);
  if (code) Object.assign(error, { code });
  return error;
}

test("a failed World request reads plainly, without Bun's developer hint", async () => {
  const url = new URL("http://127.0.0.1:9/api/world/cli");
  const cases: Array<[Error, string]> = [
    [
      bunError(
        "ECONNREFUSED: Unable to connect. Is the computer able to access the url?",
        "ECONNREFUSED",
      ),
      "nothing is listening there",
    ],
    [
      bunError(
        "The socket connection was closed unexpectedly. For more information, pass `verbose: true` in the second argument to fetch()",
        "ConnectionClosed",
      ),
      "the connection closed before World answered",
    ],
    [
      bunError(
        "The response redirected too many times. For more information, pass `verbose: true` in the second argument to fetch()",
      ),
      "The response redirected too many times",
    ],
  ];
  for (const [error, message] of cases) {
    const failed = await localWorldRequest(
      url,
      undefined,
      {},
      fail(error) as never,
    ).catch((caught: Error) => caught);
    expect(failed).toBeInstanceOf(Error);
    expect((failed as Error).message).toBe(message);
    expect((failed as Error).name).toBe("TypeError");
    expect((failed as Error).cause).toBe(error);
  }
});

test("a timeout keeps its name and message", async () => {
  const timeout = new DOMException(
    "The operation timed out.",
    "TimeoutError",
  ) as unknown as Error;
  const failed = await localWorldRequest(
    new URL("http://127.0.0.1:9/api/world/cli"),
    undefined,
    {},
    fail(timeout) as never,
  ).catch((caught: unknown) => caught);
  expect(failed).toBe(timeout);
});
