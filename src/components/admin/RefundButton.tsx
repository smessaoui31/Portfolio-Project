"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { refundOrderAction, settleRefundAction } from "@/app/actions/admin-orders";
import { Button } from "@/components/ui/Button";
import { formatEuros } from "@/lib/money";

/**
 * Refunds the whole payment through Stripe, after a confirmation: there is no undo.
 * When Stripe refuses (a dispute, for one), the admin can mark the order settled by hand.
 */
export function RefundButton({ orderId, amountCents, firstName }: { orderId: string; amountCents: number; firstName: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  const amount = formatEuros(amountCents);

  async function refund() {
    if (!window.confirm(`Rembourser ${amount} à ${firstName} ? Le remboursement part tout de suite par Stripe et ne peut pas être annulé.`)) return;
    setBusy(true);
    setError(null);
    const result = await refundOrderAction(orderId);
    setBusy(false);
    if (!result.ok) setError(result.message ?? null);
    setRefused(result.refused === true);
    router.refresh();
  }

  async function settle() {
    const question = "Marquer cette commande comme réglée, sans remboursement par Stripe ? Seulement si le client a déjà récupéré son argent (litige clos, remboursement fait autrement).";
    if (!window.confirm(question)) return;
    setBusy(true);
    const result = await settleRefundAction(orderId);
    setBusy(false);
    setError(result.ok ? null : (result.message ?? null));
    setRefused(false);
    router.refresh();
  }

  return (
    <div className="rounded-2xl border border-danger/50 bg-danger/10 p-4 text-sm text-danger">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex-1">Commande payée en ligne puis annulée : à rembourser.</span>
        <Button variant="secondary" onClick={refund} disabled={busy}>
          {busy ? "Remboursement…" : `Rembourser ${amount}`}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="mt-3 font-semibold">
          {error}
        </p>
      ) : null}
      {refused ? (
        <button
          type="button"
          onClick={settle}
          disabled={busy}
          className="mt-1 inline-flex min-h-11 items-center font-semibold underline underline-offset-4 hover:no-underline disabled:opacity-40"
        >
          Marquer comme réglée
        </button>
      ) : null}
    </div>
  );
}
