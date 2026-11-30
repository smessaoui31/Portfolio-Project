import { nextStatuses } from "./order-status";
import { COOKING_LABELS, type Cooking, type FulfillmentMode, type OrderStatus, type PaymentMethod } from "./types";

export type BoardColumn = "TO_PREPARE" | "IN_OVEN" | "READY" | "OUT_FOR_DELIVERY";

/** Columns of the service board, in the order the kitchen works. */
export const BOARD_COLUMNS: { id: BoardColumn; label: string }[] = [
  { id: "TO_PREPARE", label: "À préparer" },
  { id: "IN_OVEN", label: "Au four" },
  { id: "READY", label: "Prêtes" },
  { id: "OUT_FOR_DELIVERY", label: "En livraison" },
];

export interface BoardItem {
  quantity: number;
  name: string;
  cooking: Cooking;
  /** Names of the chosen options (size, menu composition), in order. */
  choices: string[];
  supplements: string[];
}

export interface BoardOrder {
  id: string;
  number: number;
  slotAt: Date;
  mode: FulfillmentMode;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  firstName: string;
  phone: string;
  totalCents: number;
  printedAt: Date | null;
  address: { line1: string; line2: string | null; postalCode: string; city: string } | null;
  items: BoardItem[];
}

const COLUMN_OF: Partial<Record<OrderStatus, BoardColumn>> = {
  RECEIVED: "TO_PREPARE",
  IN_OVEN: "IN_OVEN",
  READY: "READY",
  OUT_FOR_DELIVERY: "OUT_FOR_DELIVERY",
};

/** Column of an order, or null when it has nothing left for the kitchen (or is not paid yet). */
export function boardColumn(status: OrderStatus): BoardColumn | null {
  return COLUMN_OF[status] ?? null;
}

/** Late while it still has to leave the oven and its slot has passed. */
export function isLate(order: { status: OrderStatus; slotAt: Date }, now: Date): boolean {
  return (order.status === "RECEIVED" || order.status === "IN_OVEN") && order.slotAt.getTime() < now.getTime();
}

/** The step of the big button on the card: the next one, never a cancellation. */
export function primaryAction(status: OrderStatus, mode: FulfillmentMode): OrderStatus | null {
  return nextStatuses(status, mode).find((to) => to !== "CANCELLED" && to !== "NOT_COLLECTED") ?? null;
}

/** "2× Reine · Large 33 cm · Bien cuite · + Œuf" */
export function itemSummary(item: BoardItem): string {
  return [
    `${item.quantity}× ${item.name}`,
    ...item.choices,
    ...(item.cooking === "NORMAL" ? [] : [COOKING_LABELS[item.cooking]]),
    ...item.supplements.map((s) => `+ ${s}`),
  ].join(" · ");
}

/** How long a new card keeps its "Nouvelle" mark. */
export const FRESH_ARRIVAL_MS = 120_000;

/** Ids of the orders that were not on the board before, in board order. */
export function newArrivals(known: ReadonlySet<string>, orders: { id: string }[]): string[] {
  return orders.filter((o) => !known.has(o.id)).map((o) => o.id);
}

/** A card that arrived less than two minutes ago is still marked as new. */
export function isFreshArrival(arrivedAt: number | undefined, nowMs: number): boolean {
  return arrivedAt !== undefined && nowMs - arrivedAt < FRESH_ARRIVAL_MS;
}
