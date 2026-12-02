import { expect, test } from "vitest";
import { isConfirmedOrder, shouldPlayOvenIntro } from "./oven-intro";

const play = (over: Partial<Parameters<typeof shouldPlayOvenIntro>[0]> = {}) =>
  shouldPlayOvenIntro({
    fresh: true,
    status: "RECEIVED",
    paymentFailed: false,
    seen: false,
    ...over,
  });

test("a fresh confirmed order plays the intro", () => {
  expect(play()).toBe(true);
});

test("a later visit does not", () => {
  expect(play({ fresh: false })).toBe(false);
});

test("an order already welcomed on this device does not", () => {
  expect(play({ seen: true })).toBe(false);
});

test("a payment still pending does not", () => {
  expect(play({ status: "PENDING_PAYMENT" })).toBe(false);
});

test("a failed return from Stripe does not", () => {
  expect(play({ paymentFailed: true })).toBe(false);
});

test.each(["CANCELLED", "FAILED"] as const)("a %s order does not", (status) => {
  expect(play({ status })).toBe(false);
});

test.each(["RECEIVED", "IN_OVEN", "READY", "OUT_FOR_DELIVERY"] as const)("a %s order is confirmed", (status) => {
  expect(isConfirmedOrder(status, false)).toBe(true);
});

test("a pending payment is not confirmed", () => {
  expect(isConfirmedOrder("PENDING_PAYMENT", false)).toBe(false);
});
