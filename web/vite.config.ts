import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { currentBuildVersion } from "../scripts/build-version";
import { precompressAssetsPlugin } from "../scripts/precompress-assets";
import packageJson from "./package.json";

const appVersion = currentBuildVersion(
  process.env.HERDR_WORLD_BUILD_VERSION,
  packageJson.version,
);

// Diffs request only Pierre's default pair (DEFAULT_THEMES in @pierre/diffs),
// yet its theme registry names every Shiki and Pierre theme as a lazy import,
// which shipped about 1.6 MB of themes no page could load. Every other theme
// resolves to one module that refuses to load. A theme picker would widen this.
export const BUNDLED_DIFF_THEMES = new Set(["pierre-dark", "pierre-light"]);
export const UNBUNDLED_THEME = "\0herdr-world-unbundled-theme";
export function onlyBundledDiffThemes(): Plugin {
  return {
    name: "herdr-world-bundled-diff-themes",
    enforce: "pre",
    resolveId(source) {
      const theme =
        /^@shikijs\/themes\/([\w-]+)$/.exec(source)?.[1] ??
        /^@pierre\/theme\/(pierre-[\w-]+)$/.exec(source)?.[1];
      if (theme && !BUNDLED_DIFF_THEMES.has(theme)) return UNBUNDLED_THEME;
    },
    load(id) {
      if (id === UNBUNDLED_THEME)
        return 'throw new Error("This syntax theme is not bundled with Herdr World");';
    },
  };
}

// Diffs 1.7 offers a second highlighter, Pierre's "highlights" WASM lexer with
// its own Zed theme catalog, behind a lazy import that runs only for
// `preferredHighlighter: "highlights"`. World always asks for "shiki-wasm"
// (DiffContentView, diffViewer), yet the backend shipped twice (app and diff
// worker, about 580 KB each) with 76 Zed theme files (#1729). Those modules
// load as one that refuses, as unbundled themes do.
export const UNSELECTED_HIGHLIGHTER_MODULES = [
  // The backend the main thread imports from getSharedHighlighter.
  /[\\/]@pierre[\\/]diffs[\\/]dist[\\/]highlighter[\\/]backends[\\/]highlights\.js$/,
  // The same backend in the diff worker's prebuilt bundle.
  /[\\/]@pierre[\\/]diffs[\\/]dist[\\/]worker[\\/]highlights-[\w-]+\.js$/,
  // The Zed theme catalog, read only when the backend is "highlights".
  /[\\/]@pierre[\\/]highlights[\\/]dist[\\/]themes[\\/]loader\.js$/,
];
export function onlyShikiDiffHighlighter(): Plugin {
  return {
    name: "herdr-world-shiki-diff-highlighter",
    enforce: "pre",
    load(id) {
      if (UNSELECTED_HIGHLIGHTER_MODULES.some((module) => module.test(id)))
        return 'throw new Error("Herdr World ships only the shiki-wasm diff highlighter");';
    },
  };
}

// Town's first frame loads WorldFoundationApp and everything it imports
// statically. Lazy views and dialogs (Desk, Board, Groups…) share many of those
// modules, and each distinct sharing set would otherwise become its own small
// startup file. Keep the shared app modules in one startup chunk (#1479).
export const WORLD_FOUNDATION_APP = fileURLToPath(
  new URL("./src/world/WorldFoundationApp.tsx", import.meta.url),
);
export function worldStartupSharedChunk(app = WORLD_FOUNDATION_APP) {
  let startup: Set<string> | undefined;
  return (
    id: string,
    ctx: {
      getModuleInfo(
        id: string,
      ): { importers: string[]; importedIds: string[] } | null;
    },
  ) => {
    if (!startup) {
      startup = new Set();
      // fileURLToPath uses native separators; Vite's module IDs always use '/'.
      const pending = [app.replace(/\\/g, "/")];
      for (let next = pending.pop(); next; next = pending.pop()) {
        if (startup.has(next)) continue;
        startup.add(next);
        pending.push(...(ctx.getModuleInfo(next)?.importedIds ?? []));
      }
    }
    if (!startup.has(id) || /node_modules/.test(id)) return null;
    const known = startup;
    const info = ctx.getModuleInfo(id);
    return info?.importers.some((importer) => !known.has(importer))
      ? "world-startup"
      : null;
  };
}

/**
 * Town's view (TownView.tsx) and what it imports statically load with
 * Town's first frame too. The World view's lazy chunk shares many of
 * Town's modules (its places, peeks, moves and lenses), and each distinct
 * sharing set would otherwise become its own small startup file: keep those
 * shared Town modules with the small spatial helpers, in one startup chunk.
 */
const TOWN_VIEW = fileURLToPath(
  new URL("./src/world/TownView.tsx", import.meta.url),
);
/**
 * Parts Town loads itself after its first frame: what they share with Town
 * stays in Town's chunk, which is loaded before them, rather than moving to
 * spatial-shared, where it would import Town's chunk back.
 */
const TOWN_LAZY_PARTS = [
  fileURLToPath(new URL("./src/world/town/TownBusLayer.tsx", import.meta.url)),
];

export function townSharedChunk(
  town = TOWN_VIEW,
  app = WORLD_FOUNDATION_APP,
  townParts = TOWN_LAZY_PARTS,
) {
  let reach: ((from: string) => Set<string>) | undefined;
  let townGraph: Set<string> | undefined;
  let appGraph: Set<string> | undefined;
  let known: Set<string> | undefined;
  return (
    id: string,
    ctx: {
      getModuleInfo(
        id: string,
      ): { importers: string[]; importedIds: string[] } | null;
    },
  ) => {
    reach ??= (from) => {
      const seen = new Set<string>();
      const pending = [from.replace(/\\/g, "/")];
      for (let next = pending.pop(); next; next = pending.pop()) {
        if (seen.has(next)) continue;
        seen.add(next);
        pending.push(...(ctx.getModuleInfo(next)?.importedIds ?? []));
      }
      return seen;
    };
    townGraph ??= reach(town);
    appGraph ??= reach(app);
    if (!townGraph.has(id) || appGraph.has(id) || /node_modules/.test(id))
      return null;
    const ours = (known ??= new Set(
      [townGraph, ...townParts.map(reach)].flatMap((g) => [...g]),
    ));
    return ctx
      .getModuleInfo(id)
      ?.importers.some((importer) => !ours.has(importer))
      ? "spatial-shared"
      : null;
  };
}

// In dev, the web app talks to the bridge through Vite's proxy so the
// frontend can use a relative /ws URL (same origin, no hardcoded port).
export default defineConfig(({ mode }) => {
  const devtools =
    mode === "development" || process.env.HERDR_WORLD_BUILD_DEVTOOLS === "1";
  return {
    // Hashed /assets/* ship with brotli and gzip variants (#1245).
    plugins: [
      react(),
      onlyBundledDiffThemes(),
      onlyShikiDiffHighlighter(),
      precompressAssetsPlugin(),
    ],
    define: {
      __HERDR_WORLD_VERSION__: JSON.stringify(appVersion),
      __HERDR_WORLD_BROWSER__: "true",
      // World's development tools (event traces, renderer counters) exist only
      // in development builds: the dev server, or HERDR_WORLD_BUILD_DEVTOOLS=1.
      // Release and package builds never set it (src/world/devtools/flag.ts).
      __HERDR_WORLD_DEVTOOLS__: JSON.stringify(devtools),
    },
    resolve: {
      alias: [
        // Release builds get inert stand-ins for the devtools modules.
        ...(devtools
          ? []
          : [
              {
                find: /^.*\/devtools\/(trace|TraceOverlay)$/,
                replacement: fileURLToPath(
                  new URL("./src/world/devtools/release.ts", import.meta.url),
                ),
              },
            ]),
        {
          // Diffs always use Shiki's WASM engine ("shiki-wasm"); keep the
          // never-selected JavaScript regex engine out of the app and worker.
          find: /^shiki\/engine\/javascript$/,
          replacement: fileURLToPath(
            new URL("./src/shikiJavaScriptEngine.ts", import.meta.url),
          ),
        },
        {
          find: /^shiki\/wasm$/,
          replacement: fileURLToPath(
            new URL("./src/shikiWasm.ts", import.meta.url),
          ),
        },
        {
          // Diffs 1.6 pre-resolves grammars on the main thread via shiki/langs.
          // Share World's lazy language registry with both import paths.
          find: /^shiki(?:\/langs)?$/,
          replacement: fileURLToPath(
            new URL("./src/shiki.ts", import.meta.url),
          ),
        },
      ],
    },
    worker: {
      format: "es",
      plugins: () => [onlyBundledDiffThemes(), onlyShikiDiffHighlighter()],
      rolldownOptions: {
        // Diffs 1.6 receives resolved grammars/themes from the main thread.
        // Remove its unreachable worker-side loaders and duplicate assets.
        transform: { define: { __DIFFS_WORKER__: "true" } },
      },
    },
    build: {
      // Retain Vite 5's browser baseline instead of Vite 7's newer default.
      target: ["es2020", "edge88", "firefox78", "chrome87", "safari14"],
      // The asset check follows static imports from the entry, excluding lazy features.
      manifest: true,
      // No public source maps (#1479): the maps weigh more than twice the
      // whole 14 MiB asset budget, and their source paths are relative to this
      // output directory, so a build outside the checkout would publish the
      // builder's folders. `bun scripts/web-bundle-report.ts` builds hidden
      // maps for local size and debugging work.
      sourcemap: false,
      // Build straight into the server's static dir so the backend can serve it.
      outDir: "../server/public",
      emptyOutDir: true,
      rolldownOptions: {
        // A dynamic import that another module also imports statically stays in
        // the eager chunk, so the lazy boundary silently does nothing.
        onLog(level, log, handler) {
          if (log.code === "INEFFECTIVE_DYNAMIC_IMPORT")
            throw new Error(log.message);
          handler(level, log);
        },
        output: {
          codeSplitting: {
            groups: [
              {
                // Share startup transport and small agent RPC helpers without extra requests.
                name: "bridge-client",
                test: /src[\\/](?:api|connectionHttp|useConnectionClient|agentIntegrations|agentLauncher)\.tsx?$/,
              },
              {
                // These startup preferences share storage; keep their small
                // helpers together instead of adding utility-only requests.
                name: "browser-preferences",
                test: /src[\\/](?:browserStorage|layoutPreferences|shortcutPreferences)\.ts$/,
              },
              {
                // Keep startup UI primitives together without loading feature-only icons.
                name: "ui-runtime",
                test: /(?:node_modules[\\/](?:lucide-react|react|react-dom|scheduler|@radix-ui|@floating-ui)[\\/]|src[\\/](?:utils\.ts|components[\\/]ui[\\/]popover\.tsx)$)/,
                tags: ["$initial"],
              },
              {
                // The Library, its Town sign and Chat's Made summary read memory and
                // the artefact shelf together; keep both clients in one lazy asset.
                name: "memoryClient",
                test: /src[\\/]world[\\/]memory[\\/](?:memoryClient|artefactShelfClient)\.ts$/,
              },
              {
                // Town and the World view share the small helpers of
                // world/spatial and world/places (look, state colours,
                // daylight, lenses, fuel, usage and limits) and what they
                // read: one asset keeps
                // Town's first frame to the requests it had alone.
                name: "spatial-shared",
                includeDependenciesRecursively: false,
                test: /(?:src[\\/]world[\\/](?:spatial[\\/](?:outOfFuel|look|stateColors|daylight|lens|lensHarness)|places[\\/](?:limits|usage|usagePreview|usageScale)|scale[\\/]scaleValues|testing[\\/]usageFixture|officeObservability|coreSeen)|shared[\\/](?:usageStop|usageLimitText))\.ts$/,
              },
              {
                // The rest of what Town shares with the World view's lazy
                // chunk, in the same startup chunk (townSharedChunk).
                name: townSharedChunk(),
                includeDependenciesRecursively: false,
              },
              {
                // Feature-only icons and name dictionaries share one lazy asset.
                name: "feature-icons",
                test: /node_modules[\\/](?:lucide-react|unique-names-generator)[\\/]/,
              },
              {
                // File and code previews load these together. Preserve one lazy editor
                // boundary instead of a separate chunk for each editor package.
                name: "code-preview",
                test: /node_modules[\\/](?:@codemirror|@lezer|codemirror)[\\/]/,
              },
              // Rare grammars share one lazy chunk per family, but only the
              // grammars named here: one they embed (javascript, css, shell,
              // markdown, c, java…) keeps its own chunk, so a common
              // language's diff never fetches the whole family.
              {
                name: "syntax-config",
                includeDependenciesRecursively: false,
                test: /@shikijs\/langs\/dist\/(awk|diff|docker|ini|json5|jsonl|make|nginx|proto|toml|xml|yaml)\.mjs$/,
              },
              {
                name: "syntax-extra",
                includeDependenciesRecursively: false,
                test: /@shikijs\/langs\/dist\/(clojure|crystal|elixir|elm|erlang|fsharp|groovy|haskell|kotlin|common-lisp|lua|r|scala)\.mjs$/,
              },
              {
                debugName: "world-startup",
                name: worldStartupSharedChunk(),
              },
            ],
          },
        },
      },
    },

    server: {
      port: 5173,
      proxy: {
        "/ws": { target: "http://127.0.0.1:8788", ws: true },
        "/api": { target: "http://127.0.0.1:8788" },
        // Installation metadata is instance-specific, including in development.
        "/manifest.json": { target: "http://127.0.0.1:8788" },
        // Code view: installed IDEs World proxies under /ide/<instance>/.
        "/ide/": { target: "http://127.0.0.1:8788", ws: true },
        // Let an unauthenticated dev client reach the bridge login page instead
        // of repeatedly loading the Vite SPA at /login and redirecting again.
        "/login": { target: "http://127.0.0.1:8788" },
      },
    },
  };
});
