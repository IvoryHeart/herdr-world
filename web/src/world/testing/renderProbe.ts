/**
 * Counts which React components rendered in each commit, for browser
 * fixtures. Import it before React DOM loads: it installs the DevTools hook
 * React DOM reports its commits to.
 *
 * A fiber rendered in a commit only when it is a new object compared with
 * the previous committed tree and React marked it PerformedWork. A bailed-out
 * subtree keeps its fiber objects (and their stale flags and alternates), so
 * neither flags nor alternate props alone tell whether it rendered.
 */

type Fiber = {
  tag: number;
  type: unknown;
  child: Fiber | null;
  sibling: Fiber | null;
  flags: number;
  stateNode: unknown;
  memoizedProps: Record<string, unknown> | null;
  memoizedState: unknown;
  alternate: Fiber | null;
  dependencies: { firstContext: ContextDependency | null } | null;
};
type ContextDependency = {
  context: { displayName?: string };
  memoizedValue: unknown;
  next: ContextDependency | null;
};
type Hook = {
  memoizedState: unknown;
  queue: { getSnapshot?: unknown } | null;
  next: Hook | null;
};

const PERFORMED_WORK = 1;
const HOST_COMPONENT = 5;
// Function, class, forwardRef and simple memo components: the fibers that
// run component code.
const COMPONENT_TAGS = new Set([0, 1, 11, 15]);

/** One region of the page: the component fibers under a host element. */
export type RenderRegion = {
  name: string;
  selector: string;
  /** The region's root component: its props are compared commit to commit. */
  root?: (props: Record<string, unknown>) => boolean;
};

export type RegionCommit = {
  /** Component fibers that rendered under the region in this commit. */
  renders: number;
  /** Their component names, as the build left them. */
  names: string[];
  /** Root props whose identity changed since the previous commit. */
  changedProps: string[];
  /**
   * The components whose own update started a render here (no rendering
   * component above them in the region), each with what changed: a state
   * hook (`state#3=value`), an external store hook (`store getter#5=value`)
   * or a context.
   */
  sources: string[];
};

export type CommitRecord = {
  index: number;
  label: string;
  regions: Record<string, RegionCommit>;
};

type Probe = {
  commits: CommitRecord[];
  label: string;
  regions: RenderRegion[];
};

function componentName(type: unknown): string {
  if (typeof type === "function")
    return (
      (type as { displayName?: string }).displayName || type.name || "anonymous"
    );
  if (type && typeof type === "object") {
    const inner = (type as { type?: unknown; render?: unknown }).type;
    const render = (type as { render?: unknown }).render;
    return componentName(inner ?? render);
  }
  return "unknown";
}

function snapshotName(getSnapshot: unknown): string {
  return typeof getSnapshot === "function" && getSnapshot.name
    ? getSnapshot.name
    : "anonymous";
}

function preview(value: unknown): string {
  if (value && typeof value === "object")
    return Array.isArray(value)
      ? `[${value.length}]`
      : `{${Object.keys(value).slice(0, 4).join(" ")}}`;
  return String(value).slice(0, 40);
}

/** What made a component render that its parent did not render. */
function updateCause(fiber: Fiber): string {
  const previous = fiber.alternate;
  if (!previous) return "mounted";
  if (previous.memoizedProps !== fiber.memoizedProps) return "props";
  // Only hooks with an update queue (state, reducer, external store) can
  // start a render; memo and effect hooks change whenever a render runs.
  const hooks: string[] = [];
  let hook = fiber.memoizedState as Hook | null;
  let old = previous.memoizedState as Hook | null;
  for (let i = 0; hook && old; i++, hook = hook.next, old = old.next)
    if (hook.queue && !Object.is(hook.memoizedState, old.memoizedState))
      hooks.push(
        `${hook.queue.getSnapshot ? `store ${snapshotName(hook.queue.getSnapshot)}` : "state"}#${i}=${preview(hook.memoizedState)}`,
      );
  const contexts: string[] = [];
  const before = new Map<unknown, unknown>();
  for (
    let dependency = previous.dependencies?.firstContext ?? null;
    dependency;
    dependency = dependency.next
  )
    before.set(dependency.context, dependency.memoizedValue);
  for (
    let dependency = fiber.dependencies?.firstContext ?? null;
    dependency;
    dependency = dependency.next
  )
    if (!Object.is(before.get(dependency.context), dependency.memoizedValue))
      contexts.push(dependency.context.displayName ?? "context");
  return (
    [...hooks, ...contexts.map((name) => `context ${name}`)].join(",") ||
    "unknown"
  );
}

function changedKeys(
  previous: Record<string, unknown> | null,
  next: Record<string, unknown> | null,
): string[] {
  if (!previous || !next) return [];
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)]);
  return [...keys].filter((key) => !Object.is(previous[key], next[key]));
}

const probe: Probe = { commits: [], label: "", regions: [] };
// Each React root's previous committed tree.
const previousTrees = new WeakMap<object, WeakSet<Fiber>>();
const previousRootProps = new Map<string, Record<string, unknown> | null>();

let lastRoot: { current: Fiber } | null = null;

function recordCommit(root: { current: Fiber }) {
  lastRoot = root;
  const previousTree = previousTrees.get(root) ?? new WeakSet<Fiber>();
  const seen = new WeakSet<Fiber>();
  const regions: Record<string, RegionCommit> = {};
  for (const region of probe.regions)
    regions[region.name] = {
      renders: 0,
      names: [],
      changedProps: [],
      sources: [],
    };
  const rootProps = new Map<string, Record<string, unknown> | null>();
  // Iterative walk: the shell is deep enough to make recursion costly.
  // `above`: whether the nearest component above rendered in this commit.
  const stack: { fiber: Fiber; inside: string[]; above: boolean }[] = [
    { fiber: root.current, inside: [], above: false },
  ];
  while (stack.length) {
    const { fiber, inside: outer, above: outerAbove } = stack.pop()!;
    let above = outerAbove;
    seen.add(fiber);
    let inside = outer;
    if (fiber.tag === HOST_COMPONENT && fiber.stateNode instanceof Element) {
      const element = fiber.stateNode;
      const entered = probe.regions.filter(
        (region) =>
          !outer.includes(region.name) && element.matches(region.selector),
      );
      if (entered.length)
        inside = [...outer, ...entered.map((region) => region.name)];
    }
    if (COMPONENT_TAGS.has(fiber.tag)) {
      const rendered =
        !previousTree.has(fiber) && (fiber.flags & PERFORMED_WORK) !== 0;
      above = rendered;
      for (const name of inside) {
        const region = probe.regions.find(
          (candidate) => candidate.name === name,
        )!;
        if (
          region.root &&
          !rootProps.has(name) &&
          fiber.memoizedProps &&
          region.root(fiber.memoizedProps)
        )
          rootProps.set(name, fiber.memoizedProps);
        if (!rendered) continue;
        regions[name]!.renders++;
        regions[name]!.names.push(componentName(fiber.type));
        if (!outerAbove)
          regions[name]!.sources.push(
            `${componentName(fiber.type)}(${updateCause(fiber)})`,
          );
      }
    }
    if (fiber.sibling)
      stack.push({ fiber: fiber.sibling, inside: outer, above: outerAbove });
    if (fiber.child) stack.push({ fiber: fiber.child, inside, above });
  }
  for (const [name, props] of rootProps) {
    regions[name]!.changedProps = changedKeys(
      previousRootProps.get(name) ?? null,
      props,
    );
    previousRootProps.set(name, props);
  }
  previousTrees.set(root, seen);
  probe.commits.push({
    index: probe.commits.length,
    label: probe.label,
    regions,
  });
}

let rendererId = 0;
const renderers = new Map<number, unknown>();
(
  window as unknown as { __REACT_DEVTOOLS_GLOBAL_HOOK__: unknown }
).__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
  supportsFiber: true,
  renderers,
  inject(renderer: unknown) {
    renderers.set(++rendererId, renderer);
    return rendererId;
  },
  checkDCE() {},
  onScheduleFiberRoot() {},
  onCommitFiberUnmount() {},
  onPostCommitFiberRoot() {},
  onCommitFiberRoot(_id: number, root: { current: Fiber }) {
    recordCommit(root);
  },
};

/**
 * The props of the first component, in tree order, under a host element
 * matching `selector` in the last committed tree that `match` accepts. Read
 * from the root: a DOM node's own fiber reference can be the stale alternate
 * of the committed one.
 */
export function committedProps(
  selector: string,
  match: (props: Record<string, unknown>) => boolean,
): Record<string, unknown> | null {
  const stack: { fiber: Fiber; inside: boolean }[] = lastRoot
    ? [{ fiber: lastRoot.current, inside: false }]
    : [];
  while (stack.length) {
    const { fiber, inside: outer } = stack.pop()!;
    const inside =
      outer ||
      (fiber.tag === HOST_COMPONENT &&
        fiber.stateNode instanceof Element &&
        fiber.stateNode.matches(selector));
    if (
      inside &&
      COMPONENT_TAGS.has(fiber.tag) &&
      fiber.memoizedProps &&
      match(fiber.memoizedProps)
    )
      return fiber.memoizedProps;
    if (fiber.sibling) stack.push({ fiber: fiber.sibling, inside: outer });
    if (fiber.child) stack.push({ fiber: fiber.child, inside });
  }
  return null;
}

/** How many commits React has made so far. */
export const commitCount = () => probe.commits.length;

/** Watch these regions from the next commit on. */
export function watchRenderRegions(regions: RenderRegion[]) {
  probe.regions = regions;
  previousRootProps.clear();
}

/**
 * The commits made while `label` is set, from now on. The returned function
 * ends the window and returns its commits.
 */
export function recordCommits(label: string): () => CommitRecord[] {
  const start = probe.commits.length;
  probe.label = label;
  return () => {
    probe.label = "";
    return probe.commits.slice(start);
  };
}
