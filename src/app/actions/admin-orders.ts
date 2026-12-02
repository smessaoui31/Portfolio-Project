"use server";

import type { OrderStatus } from "@/domain/types";
import { requireAdmin } from "@/lib/session";
import { advanceOrderStatus, refundOrder, settleRefundByHand, type RefundOrderResult } from "@/server/lifecycle";

const REFUND_ERRORS: Record<Extract<RefundOrderResult, { ok: false }>["error"], string> = {
  NOTHING_TO_REFUND: "Cette commande n'a plus rien à rembourser : la page a été mise à jour.",
  STRIPE_REFUSED: "Stripe a refusé le remboursement (litige en cours, solde insuffisant…). Regarde ce paiement dans le tableau de bord Stripe.",
  STRIPE_UNAVAILABLE: "Stripe ne répond pas. Réessaie dans un instant.",
};

export async function advanceOrderAction(orderId: string, to: OrderStatus): Promise<{ ok: boolean; message?: string }> {
  const session = await requireAdmin();
  const result = await advanceOrderStatus(orderId, to, session.user.email);
  if (result.ok) return { ok: true };
  return {
    ok: false,
    message: result.error === "NOT_FOUND" ? "Commande introuvable." : "Ce changement n'est plus possible : la page a été mise à jour.",
  };
}

/** `refused`: Stripe answered no, so the admin may settle the order by hand instead. */
export async function refundOrderAction(orderId: string): Promise<{ ok: boolean; message?: string; refused?: boolean }> {
  const session = await requireAdmin();
  const result = await refundOrder(orderId, session.user.email);
  if (result.ok) return { ok: true };
  return { ok: false, message: REFUND_ERRORS[result.error], refused: result.error === "STRIPE_REFUSED" };
}

export async function settleRefundAction(orderId: string): Promise<{ ok: boolean; message?: string }> {
  const session = await requireAdmin();
  return (await settleRefundByHand(orderId, session.user.email)) ? { ok: true } : { ok: false, message: REFUND_ERRORS.NOTHING_TO_REFUND };
}
