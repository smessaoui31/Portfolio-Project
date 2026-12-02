import type Stripe from "stripe";
import { stampsEarned } from "@/domain/loyalty";
import { creditReferralBonus } from "./referrals";
import { choiceText } from "@/domain/options";
import { nextStatuses, trackingSteps } from "@/domain/order-status";
import type { Cooking, FulfillmentMode, OrderStatus, PaymentMethod } from "@/domain/types";
import type { Prisma, RefundStatus } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { notifyOrderReceived } from "./notifications";
import { releaseOrderResources } from "./order-resources";
import { formatEuros } from "@/lib/money";
import { cancelPaymentIntent, refundPayment, retrievePaymentIntentStatus, type RefundOutcome } from "./payments";

const REFUND_NOTE = "Paiement reçu après annulation : à rembourser";
const CANCEL_REFUND_NOTE = "Commande payée en ligne puis annulée : à rembourser";
const REFUNDED_NOTE = "Remboursement effectué";
const REFUND_SENT_NOTE = "Remboursement envoyé à Stripe : ";
const ALREADY_REFUNDED_NOTE = "Déjà remboursée dans Stripe";
const REFUNDED_IN_STRIPE_NOTE = "Remboursée depuis Stripe";
const REFUND_FAILED_NOTE = "Le remboursement a échoué : à refaire";
const SETTLED_BY_HAND_NOTE = "Réglée à la main, sans remboursement par Stripe";
const PAID_STATUSES: OrderStatus[] = ["RECEIVED", "IN_OVEN", "READY", "OUT_FOR_DELIVERY"];
export const PENDING_PAYMENT_MAX_MINUTES = 30;

/** True when the order was paid online, then cancelled, and nobody marked the refund as done. */
export function refundPending(order: { refundStatus: RefundStatus | null }): boolean {
  return order.refundStatus === "PENDING";
}

/** Waiting refund marked done, with one history line. False when it was not waiting (already done, or never due). */
export async function markRefunded(orderId: string, actor: string | null, message = REFUNDED_NOTE): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.order.updateMany({ where: { id: orderId, refundStatus: "PENDING" }, data: { refundStatus: "DONE" } });
    if (count === 0) return false;
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true } });
    await tx.orderLog.create({ data: { orderId, status: order.status, message, createdBy: actor } });
    return true;
  });
}

export type RefundOrderResult = { ok: true } | { ok: false; error: "NOTHING_TO_REFUND" | "STRIPE_REFUSED" | "STRIPE_UNAVAILABLE" };

/**
 * The admin refunds an order waiting for it: everything left on the payment goes back through Stripe.
 * Two clicks at once refund once: Stripe refuses a second full refund, and the order is marked once.
 */
export async function refundOrder(orderId: string, actor: string): Promise<RefundOrderResult> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { refundStatus: true, stripePaymentIntentId: true, totalCents: true },
  });
  if (order?.refundStatus !== "PENDING" || !order.stripePaymentIntentId) return { ok: false, error: "NOTHING_TO_REFUND" };

  let outcome: RefundOutcome;
  try {
    outcome = await refundPayment(order.stripePaymentIntentId, orderId);
  } catch (error) {
    console.warn("[paiement] remboursement impossible", orderId, error instanceof Error ? error.message : error);
    return { ok: false, error: "STRIPE_UNAVAILABLE" };
  }
  if (outcome === "REFUSED") return { ok: false, error: "STRIPE_REFUSED" };
  await markRefunded(orderId, actor, outcome === "REFUNDED" ? `${REFUND_SENT_NOTE}${formatEuros(order.totalCents)}` : ALREADY_REFUNDED_NOTE);
  return { ok: true };
}

/**
 * For an order Stripe cannot refund (a dispute, a refund already made another way): the admin closes it
 * without any Stripe call. False when nothing was waiting.
 */
export function settleRefundByHand(orderId: string, actor: string): Promise<boolean> {
  return markRefunded(orderId, actor, SETTLED_BY_HAND_NOTE);
}

/** Ends an unpaid online order: Stripe intent cancelled, stock and reward released. */
async function abandonPendingOrder(order: { id: string; stripePaymentIntentId: string | null }, message: string): Promise<boolean> {
  const done = await prisma.$transaction(async (tx) => {
    const { count } = await tx.order.updateMany({ where: { id: order.id, status: "PENDING_PAYMENT" }, data: { status: "FAILED" } });
    if (count === 0) return false;
    await releaseOrderResources(tx, order.id);
    await tx.orderLog.create({ data: { orderId: order.id, status: "FAILED", message } });
    return true;
  });
  if (done && order.stripePaymentIntentId) await cancelPaymentIntent(order.stripePaymentIntentId);
  return done;
}

/** Unpaid online orders older than the limit give their stock and reward back. Returns how many expired. */
export async function expireStalePendingOrders(now: Date, maxAgeMinutes = PENDING_PAYMENT_MAX_MINUTES): Promise<number> {
  const stale = await prisma.order.findMany({
    where: { status: "PENDING_PAYMENT", createdAt: { lt: new Date(now.getTime() - maxAgeMinutes * 60_000) } },
    select: { id: true, stripePaymentIntentId: true },
  });
  let expired = 0;
  for (const order of stale) if (await abandonPendingOrder(order, "Paiement non finalisé")) expired += 1;
  return expired;
}

/** Before a new order uses the free pizza: the customer's unpaid orders release what they reserved. */
export async function releasePendingOrdersOfUser(userId: string): Promise<void> {
  const pending = await prisma.order.findMany({
    where: { userId, status: "PENDING_PAYMENT" },
    select: { id: true, stripePaymentIntentId: true },
  });
  for (const order of pending) await abandonPendingOrder(order, "Remplacée par une nouvelle commande");
}

async function creditStamps(tx: Prisma.TransactionClient, orderId: string) {
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { userId: true, mode: true, rewardCents: true, items: { select: { isPizza: true, isMenu: true } } },
  });
  if (!order.userId) return;
  const stamps = stampsEarned({
    mode: order.mode,
    rewardCents: order.rewardCents,
    hasPizzaOrMenu: order.items.some((i) => i.isPizza || i.isMenu),
  });
  if (stamps > 0) {
    await tx.loyaltyEntry.createMany({
      data: [{ userId: order.userId, orderId, kind: "EARN", stamps }],
      skipDuplicates: true,
    });
  }
  await creditReferralBonus(tx, { id: orderId, userId: order.userId, mode: order.mode });
}

export async function advanceOrderStatus(
  orderId: string,
  to: OrderStatus,
  actor: string,
): Promise<{ ok: true } | { ok: false; error: "NOT_FOUND" | "INVALID_TRANSITION" }> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { status: true, mode: true, paymentMethod: true, stripePaymentIntentId: true },
  });
  if (!order) return { ok: false, error: "NOT_FOUND" };
  if (!nextStatuses(order.status, order.mode).includes(to)) return { ok: false, error: "INVALID_TRANSITION" };
  const paidOnline = order.paymentMethod === "ONLINE" && PAID_STATUSES.includes(order.status);

  const applied = await prisma.$transaction(async (tx) => {
    const { count } = await tx.order.updateMany({ where: { id: orderId, status: order.status }, data: { status: to } });
    if (count === 0) return false;
    if (to === "COMPLETED") await creditStamps(tx, orderId);
    if (to === "CANCELLED") await releaseOrderResources(tx, orderId);
    if (to === "NOT_COLLECTED") await tx.loyaltyEntry.deleteMany({ where: { orderId, kind: "REDEEM" } });
    await tx.orderLog.create({ data: { orderId, status: to, createdBy: actor } });
    if (to === "CANCELLED" && paidOnline) {
      // An order already refunded in the Stripe dashboard stays refunded.
      const flagged = await tx.order.updateMany({ where: { id: orderId, refundStatus: null }, data: { refundStatus: "PENDING" } });
      if (flagged.count > 0) await tx.orderLog.create({ data: { orderId, status: to, message: CANCEL_REFUND_NOTE, createdBy: actor } });
    }
    return true;
  });
  if (applied && to === "CANCELLED" && order.status === "PENDING_PAYMENT" && order.stripePaymentIntentId) {
    await cancelPaymentIntent(order.stripePaymentIntentId);
  }
  return applied ? { ok: true } : { ok: false, error: "INVALID_TRANSITION" };
}

/**
 * The courier scanned the ticket: a delivery that is received or in the oven goes out.
 * Already out: nothing changes. Any other state or a pickup order cannot leave.
 */
export async function startDelivery(
  orderId: string,
  actor: string,
): Promise<{ ok: true; alreadyOut: boolean } | { ok: false; error: "NOT_FOUND" | "INVALID_TRANSITION" }> {
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { status: true, mode: true } });
  if (!order) return { ok: false, error: "NOT_FOUND" };
  if (order.mode !== "DELIVERY") return { ok: false, error: "INVALID_TRANSITION" };
  if (order.status === "OUT_FOR_DELIVERY") return { ok: true, alreadyOut: true };
  if (order.status !== "RECEIVED" && order.status !== "IN_OVEN") return { ok: false, error: "INVALID_TRANSITION" };

  const applied = await prisma.$transaction(async (tx) => {
    const { count } = await tx.order.updateMany({ where: { id: orderId, status: order.status }, data: { status: "OUT_FOR_DELIVERY" } });
    if (count === 0) return false;
    await tx.orderLog.create({ data: { orderId, status: "OUT_FOR_DELIVERY", createdBy: actor } });
    return true;
  });
  return applied ? { ok: true, alreadyOut: false } : { ok: false, error: "INVALID_TRANSITION" };
}

export async function markOrderPaid(intentId: string): Promise<void> {
  const order = await prisma.order.findUnique({ where: { stripePaymentIntentId: intentId }, select: { id: true, status: true } });
  if (!order) return;

  const paid = await prisma.$transaction(async (tx) => {
    const { count } = await tx.order.updateMany({
      where: { id: order.id, status: "PENDING_PAYMENT" },
      data: { status: "RECEIVED" },
    });
    if (count === 0) return false;
    await tx.orderLog.create({ data: { orderId: order.id, status: "RECEIVED", message: "Paiement en ligne confirmé" } });
    return true;
  });

  if (paid) {
    await notifyOrderReceived(order.id);
    return;
  }
  if (order.status === "CANCELLED" || order.status === "FAILED") {
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({ where: { id: order.id, refundStatus: null }, data: { refundStatus: "PENDING" } });
      if (count === 0) return;
      await tx.orderLog.create({ data: { orderId: order.id, status: order.status, message: REFUND_NOTE } });
    });
  }
}

/** On the return from Stripe: if the webhook has not arrived yet, ask Stripe directly. */
export async function confirmPaymentFromReturn(token: string): Promise<void> {
  const order = await prisma.order.findUnique({
    where: { trackingToken: token },
    select: { status: true, stripePaymentIntentId: true },
  });
  if (order?.status !== "PENDING_PAYMENT" || !order.stripePaymentIntentId) return;
  try {
    if ((await retrievePaymentIntentStatus(order.stripePaymentIntentId)) === "succeeded") {
      await markOrderPaid(order.stripePaymentIntentId);
    }
  } catch (error) {
    console.warn("[paiement] vérification impossible", error instanceof Error ? error.message : error);
  }
}

export async function markOrderFailed(intentId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { stripePaymentIntentId: intentId }, select: { id: true } });
    if (!order) return;
    const { count } = await tx.order.updateMany({
      where: { id: order.id, status: "PENDING_PAYMENT" },
      data: { status: "FAILED" },
    });
    if (count === 0) return;
    await releaseOrderResources(tx, order.id);
    await tx.orderLog.create({ data: { orderId: order.id, status: "FAILED", message: "Paiement en ligne annulé" } });
  });
}

const intentIdOf = (ref: string | { id: string } | null): string | null => (ref === null || typeof ref === "string" ? ref : ref.id);

/** Moves the refund state of the order paid by `intentId`, with one history line when it changed. */
async function setRefundFromStripe(intentId: string, from: (RefundStatus | null)[], to: RefundStatus, message: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { stripePaymentIntentId: intentId }, select: { id: true, status: true } });
    if (!order) return;
    const { count } = await tx.order.updateMany({
      where: { id: order.id, OR: from.map((refundStatus) => ({ refundStatus })) },
      data: { refundStatus: to },
    });
    if (count === 0) return;
    await tx.orderLog.create({ data: { orderId: order.id, status: order.status, message } });
  });
}

/**
 * `payment_intent.payment_failed` is one failed attempt: the customer can retry with the
 * same intent, so the order stays payable. Only `payment_intent.canceled` ends it.
 * A full refund in Stripe (dashboard included) marks the order refunded; a partial one changes nothing.
 */
export async function handleStripeEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case "payment_intent.succeeded":
      await markOrderPaid(event.data.object.id);
      break;
    case "payment_intent.canceled":
      await markOrderFailed(event.data.object.id);
      break;
    case "charge.refunded": {
      const intentId = intentIdOf(event.data.object.payment_intent);
      if (event.data.object.refunded && intentId) await setRefundFromStripe(intentId, [null, "PENDING"], "DONE", REFUNDED_IN_STRIPE_NOTE);
      break;
    }
    case "refund.failed": {
      const intentId = intentIdOf(event.data.object.payment_intent);
      if (intentId) await setRefundFromStripe(intentId, ["DONE"], "PENDING", REFUND_FAILED_NOTE);
      break;
    }
    default:
      break;
  }
}

export interface TrackingView {
  number: number;
  status: OrderStatus;
  mode: FulfillmentMode;
  paymentMethod: PaymentMethod;
  slotAt: string;
  firstName: string;
  items: { name: string; quantity: number; cooking: Cooking; supplements: string[]; choices: string[]; isReward: boolean }[];
  totalCents: number;
  addressShort: string | null;
  steps: { status: OrderStatus; label: string; done: boolean }[];
  /** Stamps this order is worth once completed. */
  stamps: number;
  isGuest: boolean;
  /** Completed and not rated yet. */
  canRate: boolean;
  rating: { score: number; comment: string | null } | null;
}

/** Public view of an order for its private tracking link: no e-mail, no phone. */
export async function getTracking(token: string): Promise<TrackingView | null> {
  const order = await prisma.order.findUnique({
    where: { trackingToken: token },
    include: { items: { include: { supplements: true, choices: { orderBy: { id: "asc" } } } }, rating: true },
  });
  if (!order) return null;

  const steps = trackingSteps(order.mode);
  const reached =
    order.status === "NOT_COLLECTED"
      ? steps.findIndex((s) => s.status === "READY")
      : steps.findIndex((s) => s.status === order.status);

  return {
    number: order.number,
    status: order.status,
    mode: order.mode,
    paymentMethod: order.paymentMethod,
    slotAt: order.slotAt.toISOString(),
    firstName: order.customerFirstName,
    items: order.items.map((i) => ({
      name: i.name,
      quantity: i.quantity,
      cooking: i.cooking,
      supplements: i.supplements.map((s) => s.name),
      choices: i.choices.map(choiceText),
      isReward: i.isReward,
    })),
    totalCents: order.totalCents,
    addressShort: order.mode === "DELIVERY" ? `${order.addressLine1}, ${order.postalCode} ${order.city}` : null,
    steps: steps.map((s, index) => ({ ...s, done: reached >= 0 && index <= reached })),
    stamps: stampsEarned({
      mode: order.mode,
      rewardCents: order.rewardCents,
      hasPizzaOrMenu: order.items.some((i) => i.isPizza || i.isMenu),
    }),
    isGuest: order.userId === null,
    canRate: order.status === "COMPLETED" && !order.rating,
    rating: order.rating ? { score: order.rating.score, comment: order.rating.comment } : null,
  };
}
