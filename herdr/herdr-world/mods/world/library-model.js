// The Library, from World's own answers: `herdr-world ls --json` for the
// hosts and names, `herdr-world memory list` for what each agent reads. World
// decides who reads what; nothing here counts a file again.

import { list, text } from "./colours.js";

export const memoryReply = (reply) => Array.isArray(reply.result?.sources);

export const KINDS = {
  instructions: { label: "Instructions", colour: "#4e5e95" },
  rules: { label: "Rules", colour: "#8b4e4e" },
  memory: { label: "Memory", colour: "#4d7f56" },
};

/** Every connection World can read files on, the busiest first. */
export function shelvesOf(result) {
  const shelves = list(result.groups).flatMap((group) =>
    list(group.runtimes)
      .filter((one) => one.current)
      .map((one) => {
        const panes = list(one.workspaces).flatMap((room) =>
          list(room.tabs).flatMap((tab) => list(tab.panes)),
        );
        return {
          connection: one.connection_id,
          generation: one.connection_generation ?? one.generation,
          host: text(group.label),
          runtime: text(one.label) || text(one.runtime),
          agents: panes.filter((pane) => pane.agent).length,
          looks: Object.fromEntries(
            panes.map((pane) => [
              pane.pane_id,
              {
                look: pane.look ?? null,
                identity: JSON.stringify([
                  one.connection_id,
                  "terminal",
                  pane.terminal_id ?? pane.pane_id,
                ]),
              },
            ]),
          ),
          names: Object.fromEntries(
            panes.map((pane) => [
              pane.pane_id,
              text(pane.name) || text(pane.agent),
            ]),
          ),
          rooms: Object.fromEntries(
            list(one.workspaces).map((room) => [
              room.workspace_id,
              text(room.name) || text(room.label),
            ]),
          ),
        };
      }),
  );
  const repeated = (host) =>
    shelves.filter((one) => one.host === host).length > 1;
  return shelves
    .map((one) => ({
      ...one,
      label: repeated(one.host) ? `${one.host} · ${one.runtime}` : one.host,
    }))
    .sort((a, b) => b.agents - a.agents);
}

/** One connection's catalogue as tables, bookcases and past readers. */
export function library(catalog, shelf) {
  const entries = new Map();
  for (const entry of list(catalog.entries)) {
    if (!entries.has(entry.source_id)) entries.set(entry.source_id, []);
    entries.get(entry.source_id).push(entry);
  }
  const readersOf = new Map();
  for (const reader of list(catalog.readers))
    for (const file of list(reader.files))
      if (file.mode === "startup-candidate" || file.mode === "on-demand")
        readersOf.set(file.entry_id, (readersOf.get(file.entry_id) ?? 0) + 1);
  const label = (project) => shelf.rooms[project.id] || project.label;
  const books = (source) =>
    (entries.get(source.id) ?? []).map((entry) => ({
      id: entry.id,
      source: source.id,
      path: entry.path,
      kind: source.kind,
      name: entry.path.split("/").pop(),
      folder:
        source.shape === "directory"
          ? source.path
          : source.path.slice(0, source.path.lastIndexOf("/")),
      size: entry.size,
      modifiedAt: entry.metadata_known === false ? null : entry.modified_at,
      old: entry.stale === true,
      refused: entry.state === "refused",
      readers: readersOf.get(entry.id) ?? 0,
    }));
  const shelve = (key, name, sources) => {
    const held = sources.flatMap(books);
    return {
      key,
      name,
      books: held,
      missing: sources.filter((source) => source.state === "missing").length,
    };
  };
  const sources = list(catalog.sources);
  const projects = list(catalog.projects);
  const agents = new Map(list(catalog.agents).map((one) => [one.id, one]));
  return {
    tables: projects
      .map((project) => ({
        id: project.id,
        name: label(project),
        readers: list(catalog.readers)
          .filter((one) => agents.get(one.agent_id)?.project_id === project.id)
          .map((one) => ({
            id: one.agent_id,
            ...(shelf.looks[one.agent_id] ?? {
              look: null,
              identity: JSON.stringify([
                shelf.connection,
                "terminal",
                one.agent_id,
              ]),
            }),
            name: shelf.names[one.agent_id] || one.harness,
            harness: one.harness,
            counts: one.counts,
          })),
      }))
      .filter((table) => table.readers.length),
    cases: [
      shelve(
        "user",
        "Yours",
        sources.filter((source) => source.scope === "user"),
      ),
      ...projects.map((project) =>
        shelve(
          project.id,
          label(project),
          sources.filter(
            (source) =>
              source.scope === "project" &&
              list(source.project_ids).includes(project.id),
          ),
        ),
      ),
      shelve(
        "agent",
        "Agents",
        sources.filter((source) => source.scope === "agent"),
      ),
    ].filter((one) => one.books.length),
    past: list(catalog.past_readers).length,
    fixes: list(catalog.fixes).length,
    truncated: catalog.truncated === true,
  };
}

/** The shelves the chosen project and the search leave standing. */
export function browse(view, { project, query }) {
  const words = query.trim().toLowerCase();
  const found = (value) => !words || value.toLowerCase().includes(words);
  return {
    tables: view.tables.filter((one) => !project || one.id === project),
    cases: view.cases
      .filter((one) => !project || one.key === project || one.key === "user")
      .map((one) => ({
        ...one,
        books: one.books.filter((book) =>
          found(`${one.name} ${book.name} ${book.path} ${book.folder}`),
        ),
      }))
      .filter((one) => one.books.length),
  };
}

export const sizeText = (bytes) =>
  bytes < 1024 ? `${bytes} bytes` : `${(bytes / 1024).toFixed(1)} KB`;
