import { expect, test } from "vitest";
import { actionLabel } from "./order-status";
import { BOARD_COLUMNS, boardColumn, isFreshArrival, isLate, itemSummary, newArrivals, primaryAction } from "./service-board";

test("each active status has its column", () => {
  expect(boardColumn("RECEIVED")).toBe("TO_PREPARE");
  expect(boardColumn("IN_OVEN")).toBe("IN_OVEN");
  expect(boardColumn("READY")).toBe("READY");
  expect(boardColumn("OUT_FOR_DELIVERY")).toBe("OUT_FOR_DELIVERY");
  for (const status of ["PENDING_PAYMENT", "COMPLETED", "CANCELLED", "NOT_COLLECTED", "FAILED"] as const) {
    expect(boardColumn(status)).toBeNull();
  }
  expect(BOARD_COLUMNS.map((c) => c.label)).toEqual(["À préparer", "Au four", "Prêtes", "En livraison"]);
});

test("late only before the order left the oven", () => {
  const now = new Date("2026-11-19T18:30:00Z");
  const past = new Date("2026-11-19T18:15:00Z");
  expect(isLate({ status: "RECEIVED", slotAt: past }, now)).toBe(true);
  expect(isLate({ status: "IN_OVEN", slotAt: past }, now)).toBe(true);
  expect(isLate({ status: "READY", slotAt: past }, now)).toBe(false);
  expect(isLate({ status: "OUT_FOR_DELIVERY", slotAt: past }, now)).toBe(false);
  expect(isLate({ status: "RECEIVED", slotAt: new Date("2026-11-19T18:45:00Z") }, now)).toBe(false);
});

test("primary action follows the mode", () => {
  expect(primaryAction("RECEIVED", "PICKUP")).toBe("IN_OVEN");
  expect(primaryAction("IN_OVEN", "PICKUP")).toBe("READY");
  expect(primaryAction("IN_OVEN", "DELIVERY")).toBe("OUT_FOR_DELIVERY");
  expect(primaryAction("READY", "PICKUP")).toBe("COMPLETED");
  expect(primaryAction("OUT_FOR_DELIVERY", "DELIVERY")).toBe("COMPLETED");
  expect(primaryAction("PENDING_PAYMENT", "PICKUP")).toBeNull();
  expect(primaryAction("COMPLETED", "PICKUP")).toBeNull();
});

test("item summary", () => {
  expect(itemSummary({ quantity: 2, name: "Reine", cooking: "WELL_DONE", choices: ["Large 33 cm"], supplements: ["Œuf"] })).toBe(
    "2× Reine · Large 33 cm · Bien cuite · + Œuf",
  );
  expect(itemSummary({ quantity: 1, name: "Margarita", cooking: "NORMAL", choices: [], supplements: ["Œuf", "Chèvre"] })).toBe(
    "1× Margarita · + Œuf · + Chèvre",
  );
  expect(
    itemSummary({ quantity: 1, name: "Menu Tribu", cooking: "NORMAL", choices: ["Reine", "Margarita", "Coca-Cola 33 cl"], supplements: [] }),
  ).toBe("1× Menu Tribu · Reine · Margarita · Coca-Cola 33 cl");
});

test("action labels", () => {
  expect(actionLabel("COMPLETED", "PICKUP")).toBe("Récupérée");
  expect(actionLabel("COMPLETED", "DELIVERY")).toBe("Livrée");
  expect(actionLabel("IN_OVEN", "PICKUP")).toBe("Mettre au four");
});

test("arrivals are the orders not seen before", () => {
  const known = new Set(["a", "b"]);
  expect(newArrivals(known, [{ id: "a" }, { id: "c" }, { id: "b" }, { id: "d" }])).toEqual(["c", "d"]);
  expect(newArrivals(known, [{ id: "a" }])).toEqual([]);
});

test("a new card stays marked for two minutes", () => {
  const arrivedAt = Date.parse("2026-11-19T18:00:00Z");
  expect(isFreshArrival(arrivedAt, arrivedAt + 119_000)).toBe(true);
  expect(isFreshArrival(arrivedAt, arrivedAt + 120_000)).toBe(false);
  expect(isFreshArrival(undefined, arrivedAt)).toBe(false);
});
