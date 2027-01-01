import { Bot, SquareTerminal } from "lucide-react";
import { AgentIcon } from "../../components/AgentIcon";
import type { WorldLeafObject } from "../worldObject";
import type { CodeProject } from "./codeProjects";

const STATUS_LABELS: Record<WorldLeafObject["status"], string> = {
  working: "Working",
  idle: "Idle",
  blocked: "Needs you",
  done: "Done",
  unknown: "Unknown",
};

/** Code's rail: the project's agents and terminals, each opened from here. */
export function ProjectContext({
  id,
  project,
  onOpenAgent,
  onOpenTerminal,
}: {
  id: string;
  project: CodeProject;
  onOpenAgent: (id: string) => unknown;
  onOpenTerminal: (id: string) => unknown;
}) {
  const agents = project.leaves.filter((leaf) => leaf.kind === "agent");
  const terminals = project.leaves.filter((leaf) => leaf.kind !== "agent");
  return (
    <aside
      id={id}
      className="code-view-context"
      aria-label="Project agents and terminals"
    >
      <ContextGroup
        title="Agents"
        empty="No agents in this project."
        leaves={agents}
        onOpen={onOpenAgent}
      />
      <ContextGroup
        title="Terminals"
        empty="No terminals."
        leaves={terminals}
        onOpen={onOpenTerminal}
      />
      {project.spaces.length ? (
        <p className="code-view-context-rooms">
          {project.spaces.length === 1 ? "Room" : "Rooms"}:{" "}
          {project.spaces.map((space) => space.label).join(", ")}
        </p>
      ) : null}
    </aside>
  );
}

function ContextGroup({
  title,
  empty,
  leaves,
  onOpen,
}: {
  title: string;
  empty: string;
  leaves: WorldLeafObject[];
  onOpen: (id: string) => unknown;
}) {
  return (
    <section className="code-view-context-group">
      <h3>
        {title}
        {leaves.length ? <span>{leaves.length}</span> : null}
      </h3>
      {leaves.length ? (
        <ul>
          {leaves.map((leaf) => {
            const live = !leaf.stale;
            return (
              <li key={leaf.id}>
                <button
                  type="button"
                  className="code-view-leaf"
                  data-status={leaf.status}
                  disabled={!live}
                  title={live ? `Open ${leaf.name}` : `${leaf.name} is stale`}
                  onClick={() => {
                    // Opening reports its own failures in the Inspector.
                    void Promise.resolve(onOpen(leaf.id)).catch(
                      () => undefined,
                    );
                  }}
                >
                  {leaf.kind === "agent" ? (
                    leaf.pane.agent ? (
                      <AgentIcon agent={leaf.pane.agent} compact />
                    ) : (
                      <Bot size={14} aria-hidden />
                    )
                  ) : (
                    <SquareTerminal size={14} aria-hidden />
                  )}
                  <span className="code-view-leaf-name">{leaf.name}</span>
                  {leaf.kind === "agent" ? (
                    <span className="code-view-leaf-status">
                      {STATUS_LABELS[leaf.status]}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="code-view-muted">{empty}</p>
      )}
    </section>
  );
}
