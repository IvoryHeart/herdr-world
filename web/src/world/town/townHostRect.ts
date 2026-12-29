/**
 * The Town canvas host's rectangle on the page, read again only after
 * something could have moved it: the host resizing, the window resizing or
 * zooming, or a scroll of the page or of a box that holds the host. Anchors
 * for World's connector lines follow every drawn frame; reading the
 * rectangle there forced a layout each frame (#1248). Its client size, the
 * Town's viewport, is kept the same way: a World revision commits new DOM, and
 * reading it then forced a layout inside the revision's task.
 */
export class TownHostRect {
  private rect: DOMRect | null = null;
  private client: { width: number; height: number; cover: number } | null =
    null;
  private readonly stop: () => void;

  constructor(private readonly host: HTMLElement) {
    const stale = () => {
      this.invalidate();
    };
    const scrolled = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && target.contains(host)) stale();
    };
    const resize =
      typeof ResizeObserver === "function" ? new ResizeObserver(stale) : null;
    resize?.observe(host);
    const viewport = window.visualViewport;
    window.addEventListener("resize", stale);
    viewport?.addEventListener("resize", stale);
    viewport?.addEventListener("scroll", stale);
    document.addEventListener("scroll", scrolled, {
      capture: true,
      passive: true,
    });
    this.stop = () => {
      resize?.disconnect();
      window.removeEventListener("resize", stale);
      viewport?.removeEventListener("resize", stale);
      viewport?.removeEventListener("scroll", stale);
      document.removeEventListener("scroll", scrolled, { capture: true });
    };
  }

  get(): DOMRect {
    return (this.rect ??= this.host.getBoundingClientRect());
  }

  /**
   * The host's client width and height, read again after it resized, and
   * `cover`: how far the top bar reaches over the host when it floats over
   * the page (Zen, or a view's Back, where it slides in from the top), in CSS
   * pixels; 0 while it sits above the host. Entering or leaving either
   * resizes the host, which reads it again.
   */
  clientSize(): { width: number; height: number; cover: number } {
    if (!this.client) {
      const bar = document.querySelector<HTMLElement>(".topbar.is-zen");
      this.client = {
        width: this.host.clientWidth,
        height: this.host.clientHeight,
        cover: bar
          ? Math.max(0, Math.ceil(bar.offsetHeight - this.get().top))
          : 0,
      };
    }
    return this.client;
  }

  /** Read again next time: the host's surroundings changed. */
  invalidate() {
    this.rect = null;
    this.client = null;
  }

  dispose() {
    this.stop();
    this.invalidate();
  }
}
