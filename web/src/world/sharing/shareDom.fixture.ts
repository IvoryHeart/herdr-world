import { expect, test } from "bun:test";

/**
 * Runs a share dialog test file in its own process with the React DOM
 * preload, as the other share DOM tests do. In the parent it registers the
 * one test that spawns the child and returns false; inside the child it
 * returns true and the file registers its own tests.
 */
export function insideIsolatedDom(
  meta: { path: string },
  flag: string,
  label: string,
): boolean {
  if (process.env[flag] === "1") return true;
  test(label, async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        meta.path,
      ],
      {
        env: { ...process.env, [flag]: "1" },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const [out, err, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (code !== 0) throw new Error(`${out}\n${err}`);
    expect(code).toBe(0);
  }, 30000);
  return false;
}

type Act = (callback: () => Promise<void> | void) => Promise<void>;

/**
 * What a DOM test does to a page: find a button by its label or text, click,
 * type into a field and choose in a select, each inside React's `act`.
 */
export function pageTools(act: Act) {
  const setValue = (element: Element | null, value: string) => {
    const setter = element
      ? Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")
          ?.set
      : undefined;
    setter?.call(element, value);
  };
  /** A button by its label or text: inside an open dialog first, as a person sees it. */
  const button = (label: string) => {
    const named = (candidate: HTMLButtonElement) =>
      candidate.getAttribute("aria-label") === label ||
      candidate.textContent?.trim() === label;
    const dialog = document.body.querySelector('[role="dialog"]');
    return (
      [...(dialog?.querySelectorAll("button") ?? [])].find(named) ??
      [...document.body.querySelectorAll("button")].find(named)
    );
  };
  return {
    button,
    /** A field by its accessible label, in a dialog or the page. */
    field: (label: string) =>
      document.body.querySelector<HTMLInputElement>(`[aria-label="${label}"]`),
    click: (label: string) =>
      act(async () => {
        button(label)?.click();
      }),
    type: (element: Element | null, value: string) =>
      act(async () => {
        setValue(element, value);
        element?.dispatchEvent(new Event("input", { bubbles: true }));
      }),
    choose: (element: Element | null, value: string) =>
      act(async () => {
        setValue(element, value);
        element?.dispatchEvent(new Event("change", { bubbles: true }));
      }),
    /** Ticks or unticks a checkbox or radio by clicking it. */
    tick: (element: Element | null) =>
      act(async () => {
        if (element instanceof HTMLElement) element.click();
      }),
    submit: (form: Element | null) =>
      act(async () => {
        form?.dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true }),
        );
      }),
  };
}
