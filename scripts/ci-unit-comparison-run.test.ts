import { test } from "bun:test";
import {
  REAL_COMPARISON_TIMEOUT,
  REAL_COMPARISON_TITLE,
  realComparison,
} from "./ci-unit-comparison.fixture";

// The four partition scopes run in ci-unit-comparison.test.ts; splitting the
// real comparisons keeps each file inside the unit lane's file budget.
test.each(["boundaries", "exhaustive"] as const)(
  REAL_COMPARISON_TITLE,
  realComparison,
  REAL_COMPARISON_TIMEOUT,
);
