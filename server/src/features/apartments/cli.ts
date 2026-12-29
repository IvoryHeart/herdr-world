import type { ApartmentResident } from "../../../../shared/apartments";
import type { WorldApartmentCounts } from "../../../../shared/apartmentBlocks";
import { parseApartmentPageQuery } from "../../../../shared/apartmentPages";
import { harnessName } from "../../../../shared/harnessLabels";
import { hash } from "../../../../shared/terminalColor";
import { parseCommandArgs, UsageError } from "../../cli/command";
import type { FeatureCli } from "../cli-contract";
import { apartmentsKey } from "./register";

const APARTMENTS_HELP = `Usage: herdr-world apartments [--search TEXT] [--offset N] [--json]

List finished agents, newest first, as Apartments shows them: at most 200 at a
time (--offset reads on), and how many live there by harness. --search matches
name, harness, folder, room, host and summary. Read-only: resuming or evicting
one stays in World. Last reports and session IDs are not shown.`;

/** A resident without its last report, session and folder. */
export type ListedResident = Pick<
  ApartmentResident,
  | "id"
  | "name"
  | "harness"
  | "room"
  | "tab"
  | "connection_id"
  | "connection_label"
  | "first_seen_at"
  | "moved_out_at"
  | "move_out"
  | "summary"
> & {
  look: NonNullable<ApartmentResident["shown_look"]>["look"];
  /**
   * With no look, Town draws one from this number: the hash of the terminal's
   * key, never the key, which holds the session ID of a resident World found
   * in a host's history.
   */
  look_seed: number;
};
export type ListedApartments = {
  counts: WorldApartmentCounts | null;
  found: number;
  offset: number;
  residents: ListedResident[];
};

/** @internal Exported for its unit tests. */
export const listedResident = (one: ApartmentResident): ListedResident => ({
  id: one.id,
  name: one.name,
  harness: one.harness,
  room: one.room,
  tab: one.tab,
  connection_id: one.connection_id,
  connection_label: one.connection_label,
  first_seen_at: one.first_seen_at,
  moved_out_at: one.moved_out_at,
  move_out: one.move_out,
  summary: one.summary,
  look: one.shown_look?.look ?? null,
  look_seed: hash(
    JSON.stringify([one.connection_id, "terminal", one.terminal_id]),
  ),
});

function apartmentsHuman(value: unknown) {
  const { counts, found, offset, residents } = value as ListedApartments;
  const last = offset + residents.length;
  return [
    counts
      ? `${counts.total} living here${counts.reading ? " so far (still reading)" : ""}: ${counts.harnesses.map((one) => `${one.harness ? harnessName(one.harness) : "Other"} ${one.total}`).join(", ") || "no one"}`
      : "Apartments needs World storage.",
    ...residents.map(
      (one) =>
        `  ${one.name}${one.room ? ` (${one.room})` : ""}, ${new Date(one.moved_out_at).toISOString().slice(0, 16)}Z${one.summary ? `: ${one.summary}` : ""}`,
    ),
    ...(last < found
      ? [`${found - last} more: herdr-world apartments --offset ${last}`]
      : []),
  ].join("\n");
}

export const cli: readonly FeatureCli[] = [
  {
    before: "usage",
    endpointBefore: "history",
    command: {
      name: "apartments",
      summary: "list finished agents, newest first",
      flags: ["--json", "--search", "--offset"],
      help: () => APARTMENTS_HELP,
      run: async (args, context) =>
        (await import("../../cli/world")).runWorldCommand(
          "apartments",
          args,
          context,
        ),
    },
    agent: {
      parse(args) {
        const { values } = parseCommandArgs(
          args,
          {
            json: { type: "boolean" },
            search: { type: "string" },
            offset: { type: "string" },
          },
          0,
        );
        const offset = Number(values.offset ?? 0);
        if (!Number.isSafeInteger(offset) || offset < 0)
          throw new UsageError("--offset takes a whole number");
        return {
          command: "apartments",
          params: {
            ...(values.search ? { text: values.search } : {}),
            ...(offset ? { offset } : {}),
          },
          json: values.json as boolean,
        };
      },
      human: apartmentsHuman,
    },
    handlers: {
      apartments: ({ get, params }): ListedApartments => {
        const apartments = get(apartmentsKey);
        const page = apartments.page(parseApartmentPageQuery(params) ?? {});
        return {
          counts: apartments.counts(),
          found: page.found,
          offset: page.offset,
          residents: page.residents.map(listedResident),
        };
      },
    },
  },
];
