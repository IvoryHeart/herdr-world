import { afterEach, expect, test } from "bun:test";
import { applyAppAppearance } from "./appAppearance";
const originalDocument = Object.getOwnPropertyDescriptor(
  globalThis,
  "document",
);
const originalStorage = Object.getOwnPropertyDescriptor(
  globalThis,
  "localStorage",
);
afterEach(() => {
  for (const [key, descriptor] of [
    ["document", originalDocument],
    ["localStorage", originalStorage],
  ] as const) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});
test("default shell scale avoids layout; non-default scale retains portal compensation", () => {
  let probes = 0;
  const values = new Map<string, string>();
  const style = {
    zoom: "",
    colorScheme: "",
    setProperty: (key: string, value: string) => values.set(key, value),
    removeProperty: (key: string) => values.delete(key),
  };
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      documentElement: { dataset: {}, style },
      body: { append: () => {} },
      createElement: () => {
        probes++;
        return {
          style: { cssText: "" },
          getBoundingClientRect: () => ({ top: 125 }),
          remove: () => {},
        };
      },
    },
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { setItem: () => {} },
  });
  const appearance = {
    theme: "dark",
    accentColor: "blue",
    resolvedTheme: "dark",
    blackBackground: false,
    uiScale: 100,
  } as const;
  applyAppAppearance(appearance);
  expect(probes).toBe(0);
  expect(style.zoom).toBe("");
  expect(values.get("--popover-portal-zoom")).toBe("1");
  applyAppAppearance({ ...appearance, uiScale: 125 });
  expect(probes).toBe(1);
  expect(style.zoom).toBe("1.25");
  expect(values.get("--popover-portal-zoom")).toBe("0.8");
});
