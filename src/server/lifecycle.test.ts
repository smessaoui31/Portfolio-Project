import type Stripe from "stripe";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { prisma } from "@/lib/db";
import { runSeed } from "../../prisma/seed";
import {
  advanceOrderStatus,
  confirmPaymentFromReturn,
  expireStalePendingOrders,
  getTracking,
  handleStripeEvent,
  markRefunded,
  refundOrder,
  refundPending,
  settleRefundByHand,
} from "./lifecycle";
import { formatEuros } from "@/lib/money";
import { placeOrder } from "./orders";
import { resetDb } from "./test/db";
import { makeOrder, makeUser } from "./test/fixtures";

const sent: { to: string }[] = [];
vi.mock("@/lib/email", () => ({
  sendEmail: async (msg: { to: string }) => {
    sent.push(msg);
    return { delivered: false };
  },
}));
let intentCounter = 0;
const stripeCalls = vi.hoisted(() => ({
  cancelled: [] as string[],
  status: "requires_payment_method",
  refunds: [] as string[],
  /** Answers of the next refunds, in order; "REFUNDED" once empty. "THROW" stands for Stripe being unreachable. */
  refundOutcomes: [] as string[],
  beforeRefund: null as null | ((intentId: string) => Promise<void>),
}));
vi.mock("@/server/payments", () => ({
  isOnlinePaymentEnabled: () => true,
  createPaymentIntent: async () => ({ intentId: `pi_lifecycle_${++intentCounter}`, clientSecret: "cs_test" }),
  cancelPaymentIntent: async (id: string) => {
    stripeCalls.cancelled.push(id);
  },
  retrievePaymentIntentStatus: async () => stripeCalls.status,
  refundPayment: async (intentId: string) => {
    stripeCalls.refunds.push(intentId);
    await stripeCalls.beforeRefund?.(intentId);
    const outcome = stripeCalls.refundOutcomes.shift() ?? "REFUNDED";
    if (outcome === "THROW") throw new Error("Stripe unreachable");
    return outcome;
  },
}));

const NOW = new Date("2026-11-19T18:02:00Z");
let MARG = "";
let MEDIUM: { slotId: string; optionId: string }[] = [];

/** The Médium size choice of a seeded pizza (every seeded pizza has a required size). */
async function medium(productId: string) {
  const slot = await prisma.productOptionGroup.findFirstOrThrow({ where: { productId, group: { name: "Taille" } }, include: { group: { include: { options: true } } } });
  return [{ slotId: slot.id, optionId: slot.group.options.find((o) => o.name === "Médium 26 cm")!.id }];
}


const event = (type: string, id: string) => ({ type, data: { object: { id } } }) as unknown as Stripe.Event;
type IntentRef = string | { id: string } | null;
const chargeRefunded = (intent: IntentRef, refunded = true) =>
  ({ type: "charge.refunded", data: { object: { id: "ch_1", payment_intent: intent, refunded } } }) as unknown as Stripe.Event;
const refundFailed = (intent: IntentRef) =>
  ({ type: "refund.failed", data: { object: { id: "re_1", payment_intent: intent } } }) as unknown as Stripe.Event;

const line = (quantity = 1) => [{ productId: MARG, quantity, cooking: "NORMAL", supplementIds: [], choices: MEDIUM }];
const pickup = (over: Record<string, unknown> = {}) => ({
  mode: "PICKUP",
  slotAt: "2026-11-19T18:30:00Z",
  paymentMethod: "AT_PICKUP",
  customer: { firstName: "Karim", phone: "0612345678", email: "karim@exemple.fr" },
  lines: line(2),
  ...over,
});
const delivery = (over: Record<string, unknown> = {}) => ({
  ...pickup(),
  mode: "DELIVERY",
  slotAt: "2026-11-19T18:45:00Z",
  paymentMethod: "ONLINE",
  address: { line1: "12 rue des Lois", postalCode: "31000", city: "Toulouse" },
  ...over,
});

async function place(input: Record<string, unknown>, userId: string | null = null) {
  const r = await placeOrder(input, { userId, now: NOW });
  if (!r.ok) throw new Error(r.message);
  return prisma.order.findUniqueOrThrow({ where: { id: r.orderId } });
}

beforeAll(async () => {
  await resetDb();
  await runSeed(prisma);
  MARG = (await prisma.product.findFirstOrThrow({ where: { name: "Margarita" } })).id;
  MEDIUM = await medium(MARG);
});

beforeEach(async () => {
  // Tests here share one database: the anti-spam counters must not carry over.
  await prisma.rateHit.deleteMany();
  sent.length = 0;
  await prisma.product.update({ where: { id: MARG }, data: { stockQuantity: 5 } });
});

describe("Stripe events", () => {
  test("webhook is idempotent", async () => {
    const order = await place(delivery());
    await handleStripeEvent(event("payment_intent.succeeded", order.stripePaymentIntentId!));
    await handleStripeEvent(event("payment_intent.succeeded", order.stripePaymentIntentId!));
    expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ status: "RECEIVED" });
    expect(sent.filter((m) => m.to === "karim@exemple.fr")).toHaveLength(1);
    expect(await prisma.orderLog.count({ where: { orderId: order.id, status: "RECEIVED" } })).toBe(1);
  });

  test("a failed attempt keeps the order payable", async () => {
    const order = await place(delivery());
    await handleStripeEvent(event("payment_intent.payment_failed", order.stripePaymentIntentId!));
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PENDING_PAYMENT");
  });

  test("a canceled payment restocks and refunds the reward once", async () => {
    const user = await makeUser({ email: "fidele@exemple.fr", stamps: 10 });
    const order = await place(pickup({ paymentMethod: "ONLINE", lines: line(3), rewardLineIndex: 0 }), user.id);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: MARG } })).stockQuantity).toBe(2);
    await handleStripeEvent(event("payment_intent.canceled", order.stripePaymentIntentId!));
    await handleStripeEvent(event("payment_intent.canceled", order.stripePaymentIntentId!));
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("FAILED");
    expect((await prisma.product.findUniqueOrThrow({ where: { id: MARG } })).stockQuantity).toBe(5);
    expect(await prisma.loyaltyEntry.count({ where: { orderId: order.id, kind: "REDEEM" } })).toBe(0);
  });

  test("late success after cancel keeps the order cancelled and flags a refund", async () => {
    const order = await place(delivery());
    expect(await advanceOrderStatus(order.id, "CANCELLED", "admin@ofrero.test")).toEqual({ ok: true });
    await handleStripeEvent(event("payment_intent.succeeded", order.stripePaymentIntentId!));
    await handleStripeEvent(event("payment_intent.succeeded", order.stripePaymentIntentId!));
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(after.status).toBe("CANCELLED");
    expect(after.refundStatus).toBe("PENDING");
    expect(sent).toHaveLength(0);
    const refundLogs = await prisma.orderLog.findMany({ where: { orderId: order.id, message: { contains: "rembourser" } } });
    expect(refundLogs).toHaveLength(1);
  });

  test("unknown events are ignored", async () => {
    await expect(handleStripeEvent(event("customer.created", "cus_1"))).resolves.toBeUndefined();
  });
});

describe("refunds from the admin", () => {
  const ADMIN = "admin@ofrero.test";
  const reload = (id: string) => prisma.order.findUniqueOrThrow({ where: { id } });
  const refundLogs = (orderId: string) =>
    prisma.orderLog.findMany({ where: { orderId, message: { in: [sentNote, "Déjà remboursée dans Stripe", "Remboursée depuis Stripe"] } } });
  let sentNote = "";

  /** A delivery paid online, then cancelled by the admin: it waits for a refund. */
  async function paidThenCancelled() {
    const order = await place(delivery());
    await handleStripeEvent(event("payment_intent.succeeded", order.stripePaymentIntentId!));
    await advanceOrderStatus(order.id, "CANCELLED", ADMIN);
    const cancelled = await reload(order.id);
    sentNote = `Remboursement envoyé à Stripe : ${formatEuros(cancelled.totalCents)}`;
    return cancelled;
  }

  beforeEach(() => {
    stripeCalls.refunds.length = 0;
    stripeCalls.refundOutcomes.length = 0;
    stripeCalls.beforeRefund = null;
  });

  test("the history of an order to refund no longer sends the admin to the Stripe dashboard", async () => {
    const cancelledAfterPaying = await paidThenCancelled();
    const paidAfterCancelling = await place(delivery());
    await advanceOrderStatus(paidAfterCancelling.id, "CANCELLED", ADMIN);
    await handleStripeEvent(event("payment_intent.succeeded", paidAfterCancelling.stripePaymentIntentId!));
    const notes = await prisma.orderLog.findMany({
      where: { orderId: { in: [cancelledAfterPaying.id, paidAfterCancelling.id] }, message: { contains: "rembourser" } },
    });
    expect(notes.map((n) => n.message).sort()).toEqual([
      "Commande payée en ligne puis annulée : à rembourser",
      "Paiement reçu après annulation : à rembourser",
    ]);
  });

  test("the admin refunds a cancelled paid order in one go", async () => {
    const order = await paidThenCancelled();
    expect(await refundOrder(order.id, ADMIN)).toEqual({ ok: true });
    expect(stripeCalls.refunds).toEqual([order.stripePaymentIntentId]);
    expect((await reload(order.id)).refundStatus).toBe("DONE");
    const logs = await refundLogs(order.id);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ message: sentNote, createdBy: ADMIN, status: "CANCELLED" });
  });

  test("two refunds at once end in one refunded order and one log line", async () => {
    const order = await paidThenCancelled();
    stripeCalls.refundOutcomes.push("REFUNDED", "ALREADY_REFUNDED");
    const results = await Promise.all([refundOrder(order.id, ADMIN), refundOrder(order.id, ADMIN)]);
    expect(results).toContainEqual({ ok: true });
    expect((await reload(order.id)).refundStatus).toBe("DONE");
    expect(await refundLogs(order.id)).toHaveLength(1);
  });

  test("a payment already refunded in Stripe marks the order refunded", async () => {
    const order = await paidThenCancelled();
    stripeCalls.refundOutcomes.push("ALREADY_REFUNDED");
    expect(await refundOrder(order.id, ADMIN)).toEqual({ ok: true });
    expect((await reload(order.id)).refundStatus).toBe("DONE");
    expect((await refundLogs(order.id)).map((l) => l.message)).toEqual(["Déjà remboursée dans Stripe"]);
  });

  test("a refund Stripe declines leaves the order to refund", async () => {
    const order = await paidThenCancelled();
    stripeCalls.refundOutcomes.push("REFUSED");
    expect(await refundOrder(order.id, ADMIN)).toEqual({ ok: false, error: "STRIPE_REFUSED" });
    expect((await reload(order.id)).refundStatus).toBe("PENDING");
    expect(await refundLogs(order.id)).toHaveLength(0);
  });

  test("Stripe being unreachable leaves the order to refund", async () => {
    const order = await paidThenCancelled();
    stripeCalls.refundOutcomes.push("THROW");
    expect(await refundOrder(order.id, ADMIN)).toEqual({ ok: false, error: "STRIPE_UNAVAILABLE" });
    expect((await reload(order.id)).refundStatus).toBe("PENDING");
  });

  test("an order with nothing to refund never reaches Stripe", async () => {
    const atPickup = await place(pickup());
    await advanceOrderStatus(atPickup.id, "CANCELLED", ADMIN);
    expect(await refundOrder(atPickup.id, ADMIN)).toEqual({ ok: false, error: "NOTHING_TO_REFUND" });

    const done = await paidThenCancelled();
    await refundOrder(done.id, ADMIN);
    stripeCalls.refunds.length = 0;
    expect(await refundOrder(done.id, ADMIN)).toEqual({ ok: false, error: "NOTHING_TO_REFUND" });
    expect(stripeCalls.refunds).toEqual([]);
  });

  test("an order Stripe cannot refund (dispute) is settled by hand once, without reaching Stripe", async () => {
    const order = await paidThenCancelled();
    stripeCalls.refundOutcomes.push("REFUSED");
    expect(await refundOrder(order.id, ADMIN)).toEqual({ ok: false, error: "STRIPE_REFUSED" });
    stripeCalls.refunds.length = 0;

    expect(await settleRefundByHand(order.id, ADMIN)).toBe(true);
    expect(await settleRefundByHand(order.id, ADMIN)).toBe(false);
    expect(stripeCalls.refunds).toEqual([]);
    expect((await reload(order.id)).refundStatus).toBe("DONE");
    const notes = await prisma.orderLog.findMany({ where: { orderId: order.id, message: "Réglée à la main, sans remboursement par Stripe" } });
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ createdBy: ADMIN, status: "CANCELLED" });
  });

  test("an order with nothing to refund cannot be settled by hand", async () => {
    const running = await place(delivery());
    await handleStripeEvent(event("payment_intent.succeeded", running.stripePaymentIntentId!));
    expect(await settleRefundByHand(running.id, ADMIN)).toBe(false);
    expect((await reload(running.id)).refundStatus).toBeNull();
  });

  test("a full refund made in the Stripe dashboard marks a waiting order refunded, once", async () => {
    const order = await paidThenCancelled();
    await handleStripeEvent(chargeRefunded(order.stripePaymentIntentId));
    await handleStripeEvent(chargeRefunded(order.stripePaymentIntentId));
    expect((await reload(order.id)).refundStatus).toBe("DONE");
    const logs = await refundLogs(order.id);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ message: "Remboursée depuis Stripe", createdBy: null, status: "CANCELLED" });
  });

  test("a full refund made in Stripe on a running order marks it refunded", async () => {
    const order = await place(delivery());
    await handleStripeEvent(event("payment_intent.succeeded", order.stripePaymentIntentId!));
    await handleStripeEvent(chargeRefunded({ id: order.stripePaymentIntentId! }));
    expect(await reload(order.id)).toMatchObject({ status: "RECEIVED", refundStatus: "DONE" });
  });

  test("cancelling an order already refunded in Stripe keeps it refunded", async () => {
    const order = await place(delivery());
    await handleStripeEvent(event("payment_intent.succeeded", order.stripePaymentIntentId!));
    await handleStripeEvent(chargeRefunded({ id: order.stripePaymentIntentId! }));
    expect(await advanceOrderStatus(order.id, "CANCELLED", ADMIN)).toEqual({ ok: true });
    expect(await reload(order.id)).toMatchObject({ status: "CANCELLED", refundStatus: "DONE" });
    expect(await prisma.orderLog.count({ where: { orderId: order.id, message: { contains: "à rembourser" } } })).toBe(0);
  });

  test("a partial refund in Stripe changes nothing", async () => {
    const order = await paidThenCancelled();
    await handleStripeEvent(chargeRefunded(order.stripePaymentIntentId, false));
    expect((await reload(order.id)).refundStatus).toBe("PENDING");
    expect(await refundLogs(order.id)).toHaveLength(0);
  });

  test("a refund the bank refuses afterwards puts the order back to refund", async () => {
    const order = await paidThenCancelled();
    await refundOrder(order.id, ADMIN);
    await handleStripeEvent(refundFailed(order.stripePaymentIntentId));
    await handleStripeEvent(refundFailed(order.stripePaymentIntentId));
    expect((await reload(order.id)).refundStatus).toBe("PENDING");
    expect(await prisma.orderLog.count({ where: { orderId: order.id, message: "Le remboursement a échoué : à refaire" } })).toBe(1);
  });

  test("refund events for payments that are not orders change nothing", async () => {
    const order = await paidThenCancelled();
    for (const e of [chargeRefunded("pi_inconnu"), chargeRefunded(null), refundFailed("pi_inconnu"), refundFailed(null)]) {
      await expect(handleStripeEvent(e)).resolves.toBeUndefined();
    }
    expect((await reload(order.id)).refundStatus).toBe("PENDING");
  });

  test("the Stripe webhook arriving during a refund leaves one refund line", async () => {
    const order = await paidThenCancelled();
    stripeCalls.beforeRefund = (intentId) => handleStripeEvent(chargeRefunded(intentId));
    expect(await refundOrder(order.id, ADMIN)).toEqual({ ok: true });
    expect((await reload(order.id)).refundStatus).toBe("DONE");
    expect(await refundLogs(order.id)).toHaveLength(1);
  });
});

describe("admin transitions", () => {
  test("pickup lifecycle credits stamps on completion only", async () => {
    const user = await makeUser({ email: "suivi@exemple.fr" });
    const order = await place(pickup(), user.id);
    for (const to of ["IN_OVEN", "READY"] as const) {
      expect(await advanceOrderStatus(order.id, to, "admin@ofrero.test")).toEqual({ ok: true });
    }
    expect(await prisma.loyaltyEntry.count({ where: { userId: user.id } })).toBe(0);
    expect(await advanceOrderStatus(order.id, "COMPLETED", "admin@ofrero.test")).toEqual({ ok: true });
    // One stamp per pickup order, even with two pizzas.
    expect(await prisma.loyaltyEntry.findFirst({ where: { orderId: order.id, kind: "EARN" } })).toMatchObject({ stamps: 1 });
    const logs = await prisma.orderLog.findMany({ where: { orderId: order.id }, orderBy: { createdAt: "asc" } });
    expect(logs.map((l) => l.status)).toEqual(["RECEIVED", "IN_OVEN", "READY", "COMPLETED"]);
    expect(logs.at(-1)?.createdBy).toBe("admin@ofrero.test");
  });

  test("a completed delivery order earns no stamp", async () => {
    const user = await makeUser({ email: "livre@exemple.fr" });
    const order = await makeOrder({ userId: user.id, mode: "DELIVERY", paymentMethod: "ONLINE", status: "OUT_FOR_DELIVERY", pizzas: 3 });
    expect(await advanceOrderStatus(order.id, "COMPLETED", "admin@ofrero.test")).toEqual({ ok: true });
    expect(await prisma.loyaltyEntry.count({ where: { orderId: order.id } })).toBe(0);
  });

  test("a completed pickup order with only a menu earns one stamp", async () => {
    const user = await makeUser({ email: "menu@exemple.fr" });
    const order = await makeOrder({ userId: user.id, status: "READY", isPizza: false, isMenu: true });
    expect(await advanceOrderStatus(order.id, "COMPLETED", "admin@ofrero.test")).toEqual({ ok: true });
    expect(await prisma.loyaltyEntry.findFirst({ where: { orderId: order.id, kind: "EARN" } })).toMatchObject({ stamps: 1 });
  });

  test("a completed pickup order with only drinks earns no stamp", async () => {
    const user = await makeUser({ email: "boisson@exemple.fr" });
    const order = await makeOrder({ userId: user.id, status: "READY", isPizza: false });
    expect(await advanceOrderStatus(order.id, "COMPLETED", "admin@ofrero.test")).toEqual({ ok: true });
    expect(await prisma.loyaltyEntry.count({ where: { orderId: order.id } })).toBe(0);
  });

  test("invalid transitions are refused", async () => {
    const order = await place(pickup());
    expect(await advanceOrderStatus(order.id, "COMPLETED", "admin@ofrero.test")).toEqual({ ok: false, error: "INVALID_TRANSITION" });
    expect(await advanceOrderStatus(order.id, "OUT_FOR_DELIVERY", "admin@ofrero.test")).toEqual({ ok: false, error: "INVALID_TRANSITION" });
    expect(await advanceOrderStatus("nope", "IN_OVEN", "admin@ofrero.test")).toEqual({ ok: false, error: "NOT_FOUND" });
  });

  test("a cancelled pickup order gives its stock back", async () => {
    const order = await place(pickup());
    expect((await prisma.product.findUniqueOrThrow({ where: { id: MARG } })).stockQuantity).toBe(3);
    await advanceOrderStatus(order.id, "CANCELLED", "admin@ofrero.test");
    expect((await prisma.product.findUniqueOrThrow({ where: { id: MARG } })).stockQuantity).toBe(5);
  });

  test("not collected keeps stock used, earns no stamps and gives the reward back", async () => {
    const user = await makeUser({ email: "absent@exemple.fr", stamps: 10 });
    const order = await place(pickup({ rewardLineIndex: 0 }), user.id);
    for (const to of ["IN_OVEN", "READY", "NOT_COLLECTED"] as const) await advanceOrderStatus(order.id, to, "admin@ofrero.test");
    expect((await prisma.product.findUniqueOrThrow({ where: { id: MARG } })).stockQuantity).toBe(3);
    expect(await prisma.loyaltyEntry.count({ where: { orderId: order.id } })).toBe(0);
  });
});

test("getTracking hides contact details and marks done steps", async () => {
  const order = await place(pickup());
  await advanceOrderStatus(order.id, "IN_OVEN", "admin@ofrero.test");
  const view = await getTracking(order.trackingToken);
  expect(view).not.toBeNull();
  expect(Object.keys(view!)).not.toContain("customerEmail");
  expect(Object.keys(view!)).not.toContain("customerPhone");
  expect(JSON.stringify(view)).not.toContain("karim@exemple.fr");
  expect(JSON.stringify(view)).not.toContain("0612345678");
  expect(view).toMatchObject({ number: order.number, status: "IN_OVEN", firstName: "Karim", addressShort: null, stamps: 1, isGuest: true });
  expect(view!.steps.map((s) => s.done)).toEqual([true, true, false, false]);
  expect(view!.items[0]).toMatchObject({ name: "Margarita", quantity: 2, cooking: "NORMAL", supplements: [], choices: ["Taille : Médium 26 cm"] });
  expect(await getTracking("unknown-token")).toBeNull();
});

describe("unpaid online orders", () => {
  const minutesAfter = (date: Date, minutes: number) => new Date(date.getTime() + minutes * 60_000);

  test("stale unpaid orders expire, are cancelled at Stripe and give stock and reward back", async () => {
    const user = await makeUser({ email: "abandon@exemple.fr", stamps: 10 });
    const stale = await place(pickup({ paymentMethod: "ONLINE", lines: line(3), rewardLineIndex: 0 }), user.id);
    const fresh = await place(delivery());
    await prisma.order.update({ where: { id: stale.id }, data: { createdAt: minutesAfter(NOW, -45) } });
    await prisma.order.update({ where: { id: fresh.id }, data: { createdAt: minutesAfter(NOW, -5) } });
    stripeCalls.cancelled.length = 0;

    expect(await expireStalePendingOrders(NOW)).toBe(1);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: stale.id } })).status).toBe("FAILED");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: fresh.id } })).status).toBe("PENDING_PAYMENT");
    expect(stripeCalls.cancelled).toEqual([stale.stripePaymentIntentId]);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: MARG } })).stockQuantity).toBe(3);
    expect(await prisma.loyaltyEntry.count({ where: { orderId: stale.id, kind: "REDEEM" } })).toBe(0);
    expect(await expireStalePendingOrders(NOW)).toBe(0);
  });

  test("a new order using the free pizza frees the customer's unpaid orders", async () => {
    const user = await makeUser({ email: "retente@exemple.fr", stamps: 10 });
    const first = await place(pickup({ paymentMethod: "ONLINE", lines: line(3), rewardLineIndex: 0 }), user.id);
    const second = await place(pickup({ lines: line(1), rewardLineIndex: 0 }), user.id);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: first.id } })).status).toBe("FAILED");
    expect(second.rewardCents).toBe(900);
  });

  test("cancelling an unpaid order from the admin cancels it at Stripe", async () => {
    const order = await place(delivery());
    stripeCalls.cancelled.length = 0;
    await advanceOrderStatus(order.id, "CANCELLED", "admin@ofrero.test");
    expect(stripeCalls.cancelled).toEqual([order.stripePaymentIntentId]);
  });

  test("cancelling a paid online order flags a refund until it is marked done", async () => {
    const order = await place(delivery());
    await handleStripeEvent(event("payment_intent.succeeded", order.stripePaymentIntentId!));
    await advanceOrderStatus(order.id, "CANCELLED", "admin@ofrero.test");
    const reload = () => prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(refundPending(await reload())).toBe(true);
    await markRefunded(order.id, "admin@ofrero.test");
    expect((await reload()).refundStatus).toBe("DONE");
    await markRefunded(order.id, "admin@ofrero.test");
    const done = await prisma.orderLog.count({ where: { orderId: order.id, message: "Remboursement effectué" } });
    expect(done).toBe(1);
  });

  test("a cancelled order paid at pickup needs no refund", async () => {
    const order = await place(pickup());
    await advanceOrderStatus(order.id, "CANCELLED", "admin@ofrero.test");
    expect(refundPending(await prisma.order.findUniqueOrThrow({ where: { id: order.id } }))).toBe(false);
  });

  test("the payment return page confirms with Stripe when the webhook is late", async () => {
    const order = await place(delivery());
    stripeCalls.status = "processing";
    await confirmPaymentFromReturn(order.trackingToken);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PENDING_PAYMENT");
    stripeCalls.status = "succeeded";
    await confirmPaymentFromReturn(order.trackingToken);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("RECEIVED");
    stripeCalls.status = "requires_payment_method";
  });
});
