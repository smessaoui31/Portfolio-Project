import { env } from "@/lib/env";
import { getStripe } from "@/lib/stripe";

/** Online payment needs both Stripe keys and the webhook secret (paid orders are confirmed by the webhook). */
export function isOnlinePaymentEnabled(): boolean {
  return Boolean(env.STRIPE_SECRET_KEY && env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY && env.STRIPE_WEBHOOK_SECRET);
}

/** Best effort: an intent that already succeeded or was cancelled cannot be cancelled again. */
export async function cancelPaymentIntent(intentId: string): Promise<void> {
  try {
    await getStripe().paymentIntents.cancel(intentId);
  } catch (error) {
    console.warn("[paiement] annulation impossible", intentId, error instanceof Error ? error.message : error);
  }
}

export type RefundOutcome = "REFUNDED" | "ALREADY_REFUNDED" | "REFUSED";

/** Stripe answered and said no (dispute, balance, key without rights): the same refund will fail again. */
const REFUSING_ERRORS = ["StripeInvalidRequestError", "StripeCardError", "StripePermissionError", "StripeAuthenticationError"];

/**
 * Refunds what is left of the payment. A refund still processing at the bank counts as done.
 * Stripe out of reach or busy (network, 5xx, rate limit) is thrown to the caller, to retry later.
 */
export async function refundPayment(intentId: string, orderId: string): Promise<RefundOutcome> {
  try {
    const refund = await getStripe().refunds.create({ payment_intent: intentId, metadata: { orderId } });
    return refund.status === "succeeded" || refund.status === "pending" ? "REFUNDED" : "REFUSED";
  } catch (error) {
    const { type, code } = error as { type?: unknown; code?: unknown };
    if (code === "charge_already_refunded") return "ALREADY_REFUNDED";
    if (typeof type === "string" && REFUSING_ERRORS.includes(type)) {
      console.warn("[paiement] remboursement refusé par Stripe", type, code);
      return "REFUSED";
    }
    throw error;
  }
}

export async function retrievePaymentIntentStatus(intentId: string): Promise<string> {
  return (await getStripe().paymentIntents.retrieve(intentId)).status;
}

export async function createPaymentIntent(order: {
  id: string;
  number: number;
  totalCents: number;
  customerEmail: string;
}): Promise<{ intentId: string; clientSecret: string }> {
  const intent = await getStripe().paymentIntents.create({
    amount: order.totalCents,
    currency: "eur",
    // Card only, whatever the dashboard enables: Apple Pay and Google Pay pay by card, while
    // Klarna, Bancontact and the like make no sense for a pizza ordered tonight.
    allowed_payment_method_types: ["card"],
    metadata: { orderId: order.id, number: String(order.number) },
    receipt_email: order.customerEmail,
    description: `O'Frero commande n°${String(order.number).padStart(4, "0")}`,
  });
  if (!intent.client_secret) throw new Error("PaymentIntent sans client_secret");
  return { intentId: intent.id, clientSecret: intent.client_secret };
}
