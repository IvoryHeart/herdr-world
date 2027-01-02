/** Long-form CSV keys are UTC date/source/metric; observations replace, never add. */
export type DailyNumber = {
  date: string;
  source: string;
  metric: string;
  value: number;
};
const header = "date,source,metric,value";
const encode = (s: string) => encodeURIComponent(s);
/** @internal */
export function mergeDaily(previous: string, rows: DailyNumber[]): string {
  const keyed = new Map<string, string>();
  for (const line of previous
    .trim()
    .split("\n")
    .filter((line) => line && line !== header)) {
    const fields = line.split(",");
    if (
      fields.length !== 4 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(fields[0]!) ||
      !Number.isFinite(Number(fields[3]))
    )
      throw new Error("Invalid existing daily.csv");
    keyed.set(fields.slice(0, 3).join(","), line);
  }
  for (const row of rows) {
    if (!Number.isFinite(row.value)) throw new Error("Non-numeric usage count");
    const key = [row.date, encode(row.source), encode(row.metric)].join(",");
    keyed.set(key, `${key},${row.value}`);
  }
  return [
    header,
    ...[...keyed]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, line]) => line),
    "",
  ].join("\n");
}
