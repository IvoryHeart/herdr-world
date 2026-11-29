import { expect, test } from "bun:test";
import { injectClock } from "./clock";
import { createRequestId } from "./requestId";

test("HTTP request identity reads the injected clock when crypto is absent", () => {
  const crypto = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  const restoreClock = injectClock({ now: () => 36 });
  Object.defineProperty(globalThis, "crypto", {
    value: undefined,
    configurable: true,
  });
  try {
    expect(createRequestId()).toMatch(/^10-/);
  } finally {
    if (crypto) Object.defineProperty(globalThis, "crypto", crypto);
    else Reflect.deleteProperty(globalThis, "crypto");
    restoreClock();
  }
});
