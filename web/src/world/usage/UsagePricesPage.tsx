import { useState } from "react";
import { USAGE_SUBSCRIBER_NOTE } from "../../../../shared/usageHarnesses";
import {
  parseUsageRates,
  USAGE_OWN_RATES_LIMIT,
  USAGE_PRICE_REFRESH_DEFAULT,
  usageModelNameValid,
  usagePriceText,
  type UsagePriceRatesSetting,
  type UsageRates,
} from "../../../../shared/usagePrices";
import {
  saveUsagePriceRates,
  setUsagePriceRefresh,
  useStoredUsagePriceRates,
  useStoredUsagePriceRefresh,
  useWorldUsagePrices,
} from "./usagePriceCommands";
import "./usagePrices.css";

const RATE_FIELDS = [
  ["input", "Input"],
  ["cache_read", "Cache read"],
  ["cache_write", "Cache write"],
  ["output", "Output"],
] as const;

type Row = { model: string } & Record<keyof UsageRates, string>;

/**
 * An edit in progress, with the stored setting it started from. Saving names
 * that setting, so World refuses the save when another view or browser
 * changed your rates while you edited, instead of overwriting them.
 */
type Draft = { rows: Row[]; expected: UsagePriceRatesSetting | null };

const rowsOf = (models: Record<string, UsageRates>): Row[] =>
  Object.entries(models).map(([model, rates]) => ({
    model,
    input: String(rates.input),
    output: String(rates.output),
    cache_read: String(rates.cache_read),
    cache_write: String(rates.cache_write),
  }));

const emptyRow = (): Row => ({
  model: "",
  input: "",
  output: "",
  cache_read: "",
  cache_write: "",
});

/**
 * The rows as World takes them, or the first reason they are not.
 *
 * @internal
 */
export function modelsOf(
  rows: readonly Row[],
): { models: Record<string, UsageRates> } | { error: string } {
  const models: Record<string, UsageRates> = {};
  for (const row of rows) {
    const model = row.model.trim();
    if (!model && RATE_FIELDS.every(([key]) => !row[key].trim())) continue;
    if (!usageModelNameValid(model))
      return { error: `“${model}” is not a model name.` };
    if (Object.hasOwn(models, model))
      return { error: `${model} is listed twice.` };
    const rates = parseUsageRates(
      Object.fromEntries(
        RATE_FIELDS.map(([key]) => [key, Number(row[key].trim() || "0")]),
      ),
    );
    if (!rates) return { error: `${model} needs four prices of 0 or more.` };
    models[model] = rates;
  }
  if (Object.keys(models).length > USAGE_OWN_RATES_LIMIT)
    return { error: `At most ${USAGE_OWN_RATES_LIMIT} models.` };
  return { models };
}

/**
 * Settings → Integrations → Usage prices (#1890): what World prices usage
 * with, the daily download of the public price list, and your own rates,
 * which beat both. Everything shown is World's published value; changes go
 * through World commands.
 */
export default function UsagePricesPage() {
  const status = useWorldUsagePrices();
  const storedRates = useStoredUsagePriceRates();
  const storedRefresh = useStoredUsagePriceRefresh();
  const published = status?.own.models;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string }>();

  // An unedited table is World's own rates; edits start from them.
  const shown = draft?.rows ?? rowsOf(published ?? {});
  // The first edit fixes what the save expects; later publications don't move it.
  const setRows = (rows: Row[]) =>
    setDraft({ rows, expected: draft ? draft.expected : storedRates });

  const refresh =
    status?.refresh ?? storedRefresh ?? USAGE_PRICE_REFRESH_DEFAULT;
  const switchRefresh = async (on: boolean) => {
    setMessage(undefined);
    const failed = await setUsagePriceRefresh(storedRefresh, on ? "on" : "off");
    if (failed) setMessage({ error: true, text: failed });
  };

  const edit = (index: number, change: Partial<Row>) =>
    setRows(shown.map((row, i) => (i === index ? { ...row, ...change } : row)));

  const save = async () => {
    if (!draft) return;
    const parsed = modelsOf(draft.rows);
    if ("error" in parsed) {
      setMessage({ error: true, text: parsed.error });
      return;
    }
    setSaving(true);
    setMessage(undefined);
    const failed = await saveUsagePriceRates(draft.expected, parsed);
    setSaving(false);
    if (failed) setMessage({ error: true, text: failed });
    else {
      setDraft(null);
      setMessage({ error: false, text: "Saved." });
    }
  };

  return (
    <div className="usage-prices">
      <p className="usage-prices-status">
        {status
          ? usagePriceText(status)
          : "World has not published its prices yet."}
      </p>
      <p className="usage-prices-hint">
        City expenses estimate dollars from these prices.{" "}
        {USAGE_SUBSCRIBER_NOTE}
      </p>
      <label className="usage-prices-switch">
        <input
          type="checkbox"
          checked={refresh === "on"}
          disabled={!status}
          onChange={(event) => void switchRefresh(event.target.checked)}
        />
        <span>
          Download the public price list once a day
          <span className="usage-prices-hint">
            {" "}
            LiteLLM's list on GitHub; World sends nothing about you. Leave off
            to stay offline: the built-in list still prices usage.
          </span>
        </span>
      </label>
      <h3 className="usage-prices-heading">Your own rates</h3>
      <p className="usage-prices-hint">
        US dollars per million tokens. They beat both lists for that model
        {status?.own.from === "file"
          ? "; these come from the older settings.json entry, and saving here replaces it."
          : "."}
      </p>
      <table className="usage-prices-table" aria-label="Your own rates">
        <thead>
          <tr>
            <th scope="col">Model</th>
            {RATE_FIELDS.map(([key, label]) => (
              <th key={key} scope="col">
                {label}
              </th>
            ))}
            <th scope="col">
              <span className="world-sr-only">Remove</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.map((row, index) => (
            // Rows have no identity of their own until saved.
            // biome-ignore lint/suspicious/noArrayIndexKey: editable draft rows
            <tr key={index}>
              <td>
                <input
                  aria-label="Model"
                  value={row.model}
                  placeholder="model-name"
                  onChange={(event) =>
                    edit(index, { model: event.target.value })
                  }
                />
              </td>
              {RATE_FIELDS.map(([key, label]) => (
                <td key={key}>
                  <input
                    aria-label={`${label} price for ${row.model || "this model"}`}
                    inputMode="decimal"
                    value={row[key]}
                    placeholder="0"
                    onChange={(event) =>
                      edit(index, { [key]: event.target.value })
                    }
                  />
                </td>
              ))}
              <td>
                <button
                  type="button"
                  aria-label={`Remove ${row.model || "this row"}`}
                  onClick={() => setRows(shown.filter((_, i) => i !== index))}
                >
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="usage-prices-actions">
        <button
          type="button"
          disabled={shown.length >= USAGE_OWN_RATES_LIMIT}
          onClick={() => setRows([...shown, emptyRow()])}
        >
          Add a model
        </button>
        <button
          type="button"
          disabled={!status || saving || draft === null}
          onClick={() => void save()}
        >
          {saving ? "Saving…" : "Save"}
        </button>
        {draft !== null ? (
          <button type="button" onClick={() => setDraft(null)}>
            Undo edits
          </button>
        ) : null}
      </div>
      {message ? (
        <p
          className={message.error ? "usage-prices-error" : "usage-prices-hint"}
          role={message.error ? "alert" : "status"}
        >
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
