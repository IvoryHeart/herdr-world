/**
 * Usage prices (#1890) in the one registry: City hall's caveat links here.
 * The page reads World's published prices and changes them through World.
 */

import { CircleDollarSign } from "lucide-react";
import { defineSettings } from "../../settings/registry";

/** The entry City hall's Price settings button opens. */
export const USAGE_PRICES_SETTINGS_ID = "integrations.usage-prices";

defineSettings("usage-prices", [
  {
    kind: "panel",
    id: USAGE_PRICES_SETTINGS_ID,
    category: "integrations",
    title: "Usage prices",
    description:
      "The price list City expenses estimate dollars with, its daily download and your own rates",
    words: [
      "cost",
      "costs",
      "expenses",
      "dollars",
      "usd",
      "price",
      "prices",
      "rates",
      "tokens",
      "litellm",
      "offline",
      "city hall",
    ],
    icon: <CircleDollarSign size={15} />,
    scope: "world",
    alsoOn: "Town: City hall's expenses board, the (i) button",
    page: { load: () => import("./UsagePricesPage") },
  },
]);
