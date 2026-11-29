import { expect, test } from "bun:test";
import {
  spaceAdmissionOrders,
  spaceAdmissionPart,
} from "./space-admission-parts";

test("CI parts partition all original host orders and local acceptance remains unfiltered", () => {
  expect(spaceAdmissionPart("full")).toEqual({
    replay: true,
    orders: [0, 1, 2, 3, 4],
  });
  const parts = ["replay", "orders-1", "orders-2"].map(spaceAdmissionPart);
  expect(parts.filter((part) => part.replay)).toHaveLength(1);
  expect(parts.flatMap((part) => part.orders)).toEqual(
    spaceAdmissionPart("full").orders,
  );
  expect(spaceAdmissionOrders).toEqual([
    [0, 1, 2, 5, 3, 4],
    [3, 4, 0, 1, 2, 5],
    [3, 4, 5, 0, 1, 2],
    [5, 0, 1, 2, 3, 4],
    [5, 3, 4, 0, 1, 2],
  ]);
  expect(() => spaceAdmissionPart("orders-3")).toThrow(
    "Unknown space-admission part",
  );
});
