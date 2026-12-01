import { beforeEach, describe, expect, test } from "vitest";
import type { FulfillmentMode, OrderStatus, PaymentMethod } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { signCourierToken } from "@/lib/courier-token";
import { COURIER_ACTOR, courierUrl, getCourierView } from "./courier";
import { startDelivery } from "./lifecycle";
import { trackingUrl } from "./notifications";
import { resetDb } from "./test/db";
import { makeOrder } from "./test/fixtures";

beforeEach(async () => {
  await resetDb();
});

async function deliveryOrder(o: { status?: OrderStatus; mode?: FulfillmentMode; paymentMethod?: PaymentMethod } = {}) {
  const order = await makeOrder({ mode: o.mode ?? "DELIVERY", status: o.status ?? "RECEIVED", paymentMethod: o.paymentMethod ?? "ONLINE" });
  return prisma.order.update({
    where: { id: order.id },
    data: { addressLine1: "12 rue des Lois", addressLine2: null, postalCode: "31100", city: "Toulouse" },
  });
}

const token = (orderId: string) => signCourierToken(orderId, env.BETTER_AUTH_SECRET);
const outLogs = (orderId: string) => prisma.orderLog.findMany({ where: { orderId, status: "OUT_FOR_DELIVERY" } });

describe("startDelivery", () => {
  test("a delivery leaves from RECEIVED or IN_OVEN and logs the courier", async () => {
    for (const status of ["RECEIVED", "IN_OVEN"] as const) {
      const order = await deliveryOrder({ status });
      expect(await startDelivery(order.id, COURIER_ACTOR)).toEqual({ ok: true, alreadyOut: false });
      expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("OUT_FOR_DELIVERY");
      const logs = await outLogs(order.id);
      expect(logs).toHaveLength(1);
      expect(logs[0].createdBy).toBe("Livreur (QR)");
    }
  });

  test("leaving twice changes nothing the second time", async () => {
    const order = await deliveryOrder();
    await startDelivery(order.id, COURIER_ACTOR);
    expect(await startDelivery(order.id, COURIER_ACTOR)).toEqual({ ok: true, alreadyOut: true });
    expect(await outLogs(order.id)).toHaveLength(1);
  });

  test("pickup, completed, cancelled and unpaid orders cannot leave", async () => {
    const cases: { mode: FulfillmentMode; status: OrderStatus }[] = [
      { mode: "PICKUP", status: "RECEIVED" },
      { mode: "DELIVERY", status: "COMPLETED" },
      { mode: "DELIVERY", status: "CANCELLED" },
      { mode: "DELIVERY", status: "PENDING_PAYMENT" },
    ];
    for (const c of cases) {
      const order = await deliveryOrder(c);
      expect(await startDelivery(order.id, COURIER_ACTOR)).toEqual({ ok: false, error: "INVALID_TRANSITION" });
      expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(c.status);
    }
  });

  test("an unknown order is not found", async () => {
    expect(await startDelivery("cm-unknown", COURIER_ACTOR)).toEqual({ ok: false, error: "NOT_FOUND" });
  });
});

describe("getCourierView", () => {
  test("the courier view shows the address without an empty line, the amount and the SMS", async () => {
    const order = await deliveryOrder();
    const view = await getCourierView(token(order.id));
    expect(view).toMatchObject({
      number: order.number,
      status: "RECEIVED",
      firstName: "Karim",
      phone: "0600000000",
      addressLines: ["12 rue des Lois", "31100 Toulouse"],
      totalCents: order.totalCents,
      toCollect: false,
      departedAt: null,
    });
    expect(view!.smsBody).toContain("il arrive vers 20:00");
    expect(view!.smsBody).toContain(trackingUrl(order.trackingToken));
  });

  test("the courier view gives the departure time once out, and the cancelled state", async () => {
    const out = await deliveryOrder();
    await startDelivery(out.id, COURIER_ACTOR);
    expect((await getCourierView(token(out.id)))!.departedAt).not.toBeNull();

    const cancelled = await deliveryOrder({ status: "CANCELLED", paymentMethod: "AT_PICKUP" });
    expect(await getCourierView(token(cancelled.id))).toMatchObject({ status: "CANCELLED", toCollect: true });
  });

  test("no view for a forged token or a pickup order", async () => {
    expect(await getCourierView("x.y")).toBeNull();
    const pickup = await deliveryOrder({ mode: "PICKUP" });
    expect(await getCourierView(token(pickup.id))).toBeNull();
  });
});

test("the QR link points to the courier page of the site", () => {
  expect(courierUrl("cmorder1")).toBe(`${env.BETTER_AUTH_URL.replace(/\/$/, "")}/livreur/${token("cmorder1")}`);
});
