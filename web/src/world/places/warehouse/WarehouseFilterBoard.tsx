import {
  PULL_REQUEST_BAY_LABELS,
  PULL_REQUEST_BAYS,
} from "../../../../../shared/worldSources";
import {
  TOWN_WAREHOUSE_NO_FILTER,
  TOWN_WAREHOUSE_YOU,
  townWarehouseChoices,
  townWarehouseFiltered,
  type TownWarehouseFilter,
  type TownWarehouseParcel,
} from "./model";

/** The filter board: selects among the facts World publishes, nothing more. */
export function WarehouseFilterBoard({
  parcels,
  filter,
  onChange,
  shown,
  total,
}: {
  parcels: readonly TownWarehouseParcel[];
  filter: TownWarehouseFilter;
  onChange(filter: TownWarehouseFilter): void;
  shown: number;
  total: number;
}) {
  const { repos, authors } = townWarehouseChoices(parcels);
  const set = <K extends keyof TownWarehouseFilter>(
    key: K,
    value: TownWarehouseFilter[K],
  ) => onChange({ ...filter, [key]: value });
  return (
    <form
      className="town-warehouse-filter"
      aria-label="Filter pull requests"
      onSubmit={(event) => event.preventDefault()}
    >
      <label>
        Repository
        <select
          value={filter.repo ?? ""}
          onChange={(event) => set("repo", event.currentTarget.value || null)}
        >
          <option value="">All</option>
          {repos.map((repo) => (
            <option key={repo} value={repo}>
              {repo}
            </option>
          ))}
        </select>
      </label>
      <label>
        Your role
        <select
          value={filter.role}
          onChange={(event) =>
            set(
              "role",
              event.currentTarget.value as TownWarehouseFilter["role"],
            )
          }
        >
          <option value="any">Any</option>
          <option value="author">Author</option>
          <option value="reviewer">Reviewer</option>
          <option value="assignee">Assignee</option>
        </select>
      </label>
      <label>
        State
        <select
          value={filter.bay ?? ""}
          onChange={(event) =>
            set(
              "bay",
              (event.currentTarget.value || null) as TownWarehouseFilter["bay"],
            )
          }
        >
          <option value="">Any</option>
          {PULL_REQUEST_BAYS.map((bay) => (
            <option key={bay} value={bay}>
              {PULL_REQUEST_BAY_LABELS[bay]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Checks
        <select
          value={filter.checks}
          onChange={(event) =>
            set(
              "checks",
              event.currentTarget.value as TownWarehouseFilter["checks"],
            )
          }
        >
          <option value="any">Any</option>
          <option value="pass">Passing</option>
          <option value="fail">Failing</option>
          <option value="pending">Running</option>
          <option value="none">None</option>
        </select>
      </label>
      <label>
        Author
        <select
          value={filter.author ?? ""}
          onChange={(event) => set("author", event.currentTarget.value || null)}
        >
          <option value="">Anyone</option>
          <option value={TOWN_WAREHOUSE_YOU}>You</option>
          {authors.map((author) => (
            <option key={author} value={author}>
              {author}
            </option>
          ))}
        </select>
      </label>
      <label>
        Search
        <input
          type="search"
          value={filter.search}
          placeholder="#412, words or repository"
          onChange={(event) => set("search", event.currentTarget.value)}
        />
      </label>
      <label>
        Sort
        <select
          value={filter.sort}
          onChange={(event) =>
            set(
              "sort",
              event.currentTarget.value as TownWarehouseFilter["sort"],
            )
          }
        >
          <option value="updated">Recently updated</option>
          <option value="oldest">Oldest first</option>
          <option value="number">Number</option>
        </select>
      </label>
      <output className="town-warehouse-filter-shown" aria-live="polite">
        Showing {shown} of {total}
      </output>
      {townWarehouseFiltered(filter) ? (
        <button
          type="button"
          onClick={() =>
            onChange({ ...TOWN_WAREHOUSE_NO_FILTER, sort: filter.sort })
          }
        >
          Clear
        </button>
      ) : null}
    </form>
  );
}
