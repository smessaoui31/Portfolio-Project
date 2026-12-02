import type { OrderStatus } from "./types";

const NOT_CONFIRMED: OrderStatus[] = ["PENDING_PAYMENT", "CANCELLED", "FAILED"];

/** The order is taken for good: paid (or to pay at pickup), not cancelled, not failed. */
export function isConfirmedOrder(status: OrderStatus, paymentFailed: boolean): boolean {
  return !paymentFailed && !NOT_CONFIRMED.includes(status);
}

/** The pizza goes into the oven once per order and device, right after a confirmed order. */
export function shouldPlayOvenIntro(input: { fresh: boolean; status: OrderStatus; paymentFailed: boolean; seen: boolean }): boolean {
  return input.fresh && isConfirmedOrder(input.status, input.paymentFailed) && !input.seen;
}
