import type { BoardOrder } from "@/domain/service-board";
import type { FulfillmentMode, OrderStatus, PaymentMethod } from "@/domain/types";
import { prisma } from "@/lib/db";
import { addDaysToKey, atParisTime } from "@/lib/time";
import { refundPending } from "../lifecycle";

export interface AdminOrderRow {
  id: string;
  number: number;
  slotAt: Date;
  mode: FulfillmentMode;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
  firstName: string;
  phone: string;
  totalCents: number;
  itemsCount: number;
  needsRefund: boolean;
  printedAt: Date | null;
}

const ACTIVE: OrderStatus[] = ["RECEIVED", "IN_OVEN", "READY", "OUT_FOR_DELIVERY"];

/** Orders whose slot falls on a Paris day, earliest slot first (failed payments left out). */
export async function listOrders(filter: {
  date: string;
  status?: OrderStatus;
  mode?: FulfillmentMode;
  activeOnly?: boolean;
}): Promise<AdminOrderRow[]> {
  const from = atParisTime(filter.date, "00:00");
  const to = atParisTime(addDaysToKey(filter.date, 1), "00:00");
  const orders = await prisma.order.findMany({
    where: {
      slotAt: { gte: from, lt: to },
      status: filter.status ?? (filter.activeOnly ? { in: ACTIVE } : { not: "FAILED" }),
      ...(filter.mode ? { mode: filter.mode } : {}),
    },
    orderBy: [{ slotAt: "asc" }, { number: "asc" }],
    include: { items: { select: { quantity: true } }, logs: { select: { message: true } } },
  });
  return orders.map((o) => ({
    id: o.id,
    number: o.number,
    slotAt: o.slotAt,
    mode: o.mode,
    paymentMethod: o.paymentMethod,
    status: o.status,
    firstName: o.customerFirstName,
    phone: o.customerPhone,
    totalCents: o.totalCents,
    itemsCount: o.items.reduce((sum, i) => sum + i.quantity, 0),
    needsRefund: refundPending(o.logs),
    printedAt: o.printedAt,
  }));
}

/** Orders of a Paris day that still need the kitchen or the driver, with what the cards show. */
export async function listServiceBoard(date: string): Promise<BoardOrder[]> {
  const orders = await prisma.order.findMany({
    where: {
      slotAt: { gte: atParisTime(date, "00:00"), lt: atParisTime(addDaysToKey(date, 1), "00:00") },
      status: { in: ACTIVE },
    },
    orderBy: [{ slotAt: "asc" }, { number: "asc" }],
    include: {
      items: {
        orderBy: { id: "asc" },
        include: { choices: { orderBy: { id: "asc" } }, supplements: { orderBy: { id: "asc" } } },
      },
    },
  });
  return orders.map((o) => ({
    id: o.id,
    number: o.number,
    slotAt: o.slotAt,
    mode: o.mode,
    status: o.status,
    paymentMethod: o.paymentMethod,
    firstName: o.customerFirstName,
    phone: o.customerPhone,
    totalCents: o.totalCents,
    printedAt: o.printedAt,
    address:
      o.mode === "DELIVERY" && o.addressLine1
        ? { line1: o.addressLine1, line2: o.addressLine2, postalCode: o.postalCode ?? "", city: o.city ?? "" }
        : null,
    items: o.items.map((i) => ({
      quantity: i.quantity,
      name: i.name,
      cooking: i.cooking,
      choices: i.choices.map((c) => c.name),
      supplements: i.supplements.map((s) => s.name),
    })),
  }));
}

export async function getAdminOrder(id: string) {
  return prisma.order.findUnique({
    where: { id },
    include: {
      items: { include: { supplements: true, choices: { orderBy: { id: "asc" } } } },
      logs: { orderBy: { createdAt: "asc" } },
      user: { select: { id: true, name: true, email: true } },
      edition: { select: { number: true } },
      rating: true,
    },
  });
}

export type AdminOrder = NonNullable<Awaited<ReturnType<typeof getAdminOrder>>>;

/** Orders that became "received" (placed at pickup or paid online) after `since`. */
export async function countNewOrders(since: Date): Promise<{ count: number; newest: string | null }> {
  const logs = await prisma.orderLog.findMany({
    where: { status: "RECEIVED", createdAt: { gt: since } },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  return { count: logs.length, newest: logs[0]?.createdAt.toISOString() ?? null };
}

/** Cancelled orders that were paid online and still wait for a refund in Stripe. */
export async function countRefundsToDo(): Promise<number> {
  const flagged = await prisma.order.findMany({
    where: { logs: { some: { message: { contains: "à rembourser" } } } },
    select: { logs: { select: { message: true } } },
  });
  return flagged.filter((o) => refundPending(o.logs)).length;
}
