"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { actionLabel, nextStatuses } from "@/domain/order-status";
import { isLate, itemSummary, primaryAction, type BoardOrder } from "@/domain/service-board";
import type { OrderStatus } from "@/domain/types";
import { formatEuros } from "@/lib/money";
import { formatParisTime } from "@/lib/time";

const number = (n: number) => `n°${String(n).padStart(4, "0")}`;

/** One order on the service board: what to make, where it goes, and the button for the next step. */
export function BoardCard({
  order,
  status,
  now,
  busy,
  error,
  onMove,
}: {
  order: BoardOrder;
  /** Status shown, which may already be the one just asked for. */
  status: OrderStatus;
  now: Date;
  busy: boolean;
  error: string | null;
  onMove: (to: OrderStatus) => void;
}) {
  const late = isLate({ status, slotAt: order.slotAt }, now);
  const next = primaryAction(status, order.mode);
  const options = nextStatuses(status, order.mode);

  return (
    <article className={`rounded-2xl border bg-surface p-4 ${late ? "border-danger" : "border-line"}`}>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`font-display text-3xl tabular-nums ${late ? "text-danger" : ""}`}>{formatParisTime(order.slotAt)}</p>
          <p className="truncate font-semibold">
            {number(order.number)} · {order.firstName}
          </p>
        </div>
        <MoreActions order={order} options={options} busy={busy} onMove={onMove} />
      </header>

      <p className="mt-2 flex flex-wrap gap-1.5 text-xs font-bold">
        {late ? <span className="rounded-full bg-danger px-2 py-0.5 text-ember-ink">En retard</span> : null}
        <span className="rounded-full border border-line-2 px-2 py-0.5">{order.mode === "PICKUP" ? "Emporter" : "Livraison"}</span>
        {order.paymentMethod === "AT_PICKUP" ? <span className="rounded-full bg-ember px-2 py-0.5 text-ember-ink">À encaisser</span> : null}
      </p>

      <ul className="mt-3 space-y-1 text-sm">
        {order.items.map((item, index) => (
          <li key={index} className="break-words">
            {itemSummary(item)}
          </li>
        ))}
      </ul>

      {order.address ? (
        <address className="mt-3 text-sm not-italic text-muted-2">
          <span className="block break-words">{order.address.line1}</span>
          {order.address.line2 ? (
            <span data-testid="address-line2" className="block break-words">
              {order.address.line2}
            </span>
          ) : null}
          <span className="block">
            {order.address.postalCode} {order.address.city}
          </span>
        </address>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-3 text-sm">
        {status === "RECEIVED" ? (
          <span className={order.printedAt ? "text-ok" : "text-muted"}>{order.printedAt ? "Ticket sorti" : "Ticket en attente"}</span>
        ) : (
          <span />
        )}
        <span className="font-semibold tabular-nums">{formatEuros(order.totalCents)}</span>
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      ) : null}

      {next ? (
        <Button size="lg" className="mt-4 w-full" disabled={busy} onClick={() => onMove(next)}>
          {actionLabel(next, order.mode)}
        </Button>
      ) : null}
    </article>
  );
}

/** "···" menu: the rarer steps and the links, closed by Escape or a click outside. */
function MoreActions({
  order,
  options,
  busy,
  onMove,
}: {
  order: BoardOrder;
  options: OrderStatus[];
  busy: boolean;
  onMove: (to: OrderStatus) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const item = "block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-2 disabled:opacity-40";
  const step = (to: OrderStatus) => (
    <button
      key={to}
      type="button"
      role="menuitem"
      disabled={busy}
      className={`${item} ${to === "CANCELLED" ? "text-danger" : ""}`}
      onClick={() => {
        setOpen(false);
        onMove(to);
      }}
    >
      {actionLabel(to, order.mode)}
    </button>
  );

  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        aria-label={`Plus d'actions pour la commande ${number(order.number)}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="rounded-full border border-line px-3 py-1 text-lg leading-none hover:bg-surface-2"
      >
        ···
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 z-10 mt-2 w-56 rounded-xl border border-line-2 bg-bg p-1 shadow-xl">
          {options.includes("NOT_COLLECTED") ? step("NOT_COLLECTED") : null}
          {options.includes("CANCELLED") ? step("CANCELLED") : null}
          <Link role="menuitem" className={item} href={`/admin/commandes/${order.id}/ticket`} target="_blank">
            Imprimer le ticket
          </Link>
          <Link role="menuitem" className={item} href={`/admin/commandes/${order.id}`}>
            Voir le détail
          </Link>
          <a role="menuitem" className={item} href={`tel:${order.phone}`}>
            Appeler le client
          </a>
        </div>
      ) : null}
    </div>
  );
}
