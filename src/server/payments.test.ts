import { beforeEach, expect, test, vi } from "vitest";

const created = vi.hoisted(() => [] as Record<string, unknown>[]);
const refunds = vi.hoisted(() => ({ calls: [] as Record<string, unknown>[], status: "succeeded", errorType: null as string | null, errorCode: null as string | null }));
vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({
    paymentIntents: {
      create: async (params: Record<string, unknown>) => {
        created.push(params);
        return { id: "pi_1", client_secret: "pi_1_secret_1" };
      },
    },
    refunds: {
      create: async (params: Record<string, unknown>) => {
        refunds.calls.push(params);
        if (refunds.errorType) throw Object.assign(new Error("Stripe error"), { type: refunds.errorType, code: refunds.errorCode ?? undefined });
        return { id: "re_1", status: refunds.status };
      },
    },
  }),
}));

const { createPaymentIntent, refundPayment } = await import("./payments");

beforeEach(() => {
  refunds.calls.length = 0;
  refunds.status = "succeeded";
  refunds.errorType = null;
  refunds.errorCode = null;
});

test("a refund asks Stripe for everything left on the payment, tagged with the order", async () => {
  expect(await refundPayment("pi_1", "order_1")).toBe("REFUNDED");
  expect(refunds.calls).toEqual([{ payment_intent: "pi_1", metadata: { orderId: "order_1" } }]);
});

test("a refund still processing at the bank counts as refunded", async () => {
  refunds.status = "pending";
  expect(await refundPayment("pi_1", "order_1")).toBe("REFUNDED");
});

test("a refund Stripe declines is reported as refused", async () => {
  refunds.status = "failed";
  expect(await refundPayment("pi_1", "order_1")).toBe("REFUSED");
});

test("a payment already refunded in Stripe is reported as such, not as an error", async () => {
  refunds.errorType = "StripeInvalidRequestError";
  refunds.errorCode = "charge_already_refunded";
  expect(await refundPayment("pi_1", "order_1")).toBe("ALREADY_REFUNDED");
});

test.each([
  ["StripeInvalidRequestError", "charge_disputed"],
  ["StripeInvalidRequestError", "balance_insufficient"],
  ["StripeCardError", "expired_card"],
  ["StripePermissionError", "secret_key_required"],
  ["StripeAuthenticationError", "api_key_expired"],
])("a refund Stripe answers with a %s (%s) is refused, since retrying will not help", async (type, code) => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  refunds.errorType = type;
  refunds.errorCode = code;
  expect(await refundPayment("pi_1", "order_1")).toBe("REFUSED");
  expect(warn).toHaveBeenCalledWith("[paiement] remboursement refusé par Stripe", type, code);
  warn.mockRestore();
});

test.each([
  ["StripeConnectionError", null],
  ["StripeAPIError", "api_error"],
  ["StripeRateLimitError", "lock_timeout"],
])("Stripe out of reach or busy (%s) reaches the caller, to retry later", async (type, code) => {
  refunds.errorType = type;
  refunds.errorCode = code;
  await expect(refundPayment("pi_1", "order_1")).rejects.toThrow("Stripe error");
});

test("online payment is by card only, whatever the Stripe dashboard enables (Apple Pay and Google Pay pay by card)", async () => {
  const intent = await createPaymentIntent({ id: "order_1", number: 12, totalCents: 2100, customerEmail: "sam@exemple.fr" });

  expect(intent).toEqual({ intentId: "pi_1", clientSecret: "pi_1_secret_1" });
  expect(created).toHaveLength(1);
  expect(created[0]).toMatchObject({ amount: 2100, currency: "eur", allowed_payment_method_types: ["card"] });
  // Stripe refuses both at once: the allowed list replaces the dashboard's dynamic payment methods.
  expect(created[0]).not.toHaveProperty("automatic_payment_methods");
});
