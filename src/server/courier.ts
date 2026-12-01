import { courierSmsText } from "@/domain/courier";
import type { OrderStatus } from "@/domain/types";
import { signCourierToken, verifyCourierToken } from "@/lib/courier-token";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { formatParisTime } from "@/lib/time";
import { trackingUrl } from "./notifications";

/** Author of the history line when the courier leaves from the ticket's QR code. */
export const COURIER_ACTOR = "Livreur (QR)";

/** Address the QR code of a delivery ticket opens. */
export function courierUrl(orderId: string): string {
  return `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/livreur/${signCourierToken(orderId, env.BETTER_AUTH_SECRET)}`;
}

export function courierOrderId(token: string): string | null {
  return verifyCourierToken(token, env.BETTER_AUTH_SECRET);
}

export interface CourierView {
  number: number;
  status: OrderStatus;
  slotAt: string;
  firstName: string;
  phone: string;
  addressLines: string[];
  totalCents: number;
  toCollect: boolean;
  /** ISO date of the latest OUT_FOR_DELIVERY history line, null before departure. */
  departedAt: string | null;
  smsBody: string;
}

/** What the courier sees after scanning: null for a forged link or a pickup order. */
export async function getCourierView(token: string): Promise<CourierView | null> {
  const orderId = courierOrderId(token);
  if (!orderId) return null;
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { logs: { where: { status: "OUT_FOR_DELIVERY" }, orderBy: { createdAt: "desc" }, take: 1 } },
  });
  if (!order || order.mode !== "DELIVERY") return null;

  return {
    number: order.number,
    status: order.status,
    slotAt: order.slotAt.toISOString(),
    firstName: order.customerFirstName,
    phone: order.customerPhone,
    addressLines: [order.addressLine1, order.addressLine2, `${order.postalCode ?? ""} ${order.city ?? ""}`.trim()].filter(
      (line): line is string => Boolean(line),
    ),
    totalCents: order.totalCents,
    toCollect: order.paymentMethod === "AT_PICKUP",
    departedAt: order.logs[0]?.createdAt.toISOString() ?? null,
    smsBody: courierSmsText({
      firstName: order.customerFirstName,
      number: order.number,
      slotTime: formatParisTime(order.slotAt),
      trackingUrl: trackingUrl(order.trackingToken),
    }),
  };
}
