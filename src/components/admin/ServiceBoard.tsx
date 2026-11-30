"use client";

import { LayoutGroup, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { advanceOrderAction } from "@/app/actions/admin-orders";
import { SNAPPY } from "@/components/motion/springs";
import { Segmented } from "@/components/ui/Segmented";
import { cancelConfirmText } from "@/domain/order-status";
import { BOARD_COLUMNS, boardColumn, type BoardColumn, type BoardOrder } from "@/domain/service-board";
import type { OrderStatus } from "@/domain/types";
import { BoardCard } from "./BoardCard";

const REFRESH_MS = 30_000;
const ERROR_MS = 8_000;

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  const copy = { ...record };
  delete copy[key];
  return copy;
}

/**
 * Today's orders in four columns. A tap moves the card at once; the server then confirms
 * (page refresh) or refuses (the card goes back and says why).
 */
export function ServiceBoard({ orders, now }: { orders: BoardOrder[]; now: string }) {
  const router = useRouter();
  const [pending, setPending] = useState<Record<string, OrderStatus>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [step, setStep] = useState<BoardColumn>("TO_PREPARE");
  const inFlight = useRef(new Set<string>());

  // Fresh orders from the server replace the statuses shown in advance, except for actions still running.
  const [shown, setShown] = useState(orders);
  if (shown !== orders) {
    setShown(orders);
    setPending((p) => Object.fromEntries(Object.entries(p).filter(([id]) => inFlight.current.has(id))));
  }

  useEffect(() => {
    const id = setInterval(() => {
      if (inFlight.current.size === 0 && document.visibilityState === "visible") router.refresh();
    }, REFRESH_MS);
    return () => clearInterval(id);
  }, [router]);

  async function move(order: BoardOrder, to: OrderStatus) {
    if (to === "CANCELLED" && !window.confirm(cancelConfirmText(order.paymentMethod === "ONLINE"))) return;
    inFlight.current.add(order.id);
    setPending((p) => ({ ...p, [order.id]: to }));
    setBusy((b) => ({ ...b, [order.id]: true }));
    setErrors((e) => without(e, order.id));
    const result = await advanceOrderAction(order.id, to);
    inFlight.current.delete(order.id);
    setBusy((b) => without(b, order.id));
    if (!result.ok) {
      setPending((p) => without(p, order.id));
      setErrors((e) => ({ ...e, [order.id]: result.message ?? "Ce changement n'a pas pu être fait." }));
      setTimeout(() => setErrors((e) => without(e, order.id)), ERROR_MS);
    }
    router.refresh();
  }

  const at = new Date(now);
  const statusOf = (order: BoardOrder) => pending[order.id] ?? order.status;
  const byColumn = (column: BoardColumn) => orders.filter((o) => boardColumn(statusOf(o)) === column);

  return (
    <div className="mb-8">
      <div className="mb-4 lg:hidden">
        <Segmented
          label="Étape"
          value={step}
          options={BOARD_COLUMNS.map((c) => ({ value: c.id, label: `${c.label} ${byColumn(c.id).length}` }))}
          onChange={setStep}
        />
      </div>
      <LayoutGroup>
        <div className="grid gap-4 lg:grid-cols-4">
          {BOARD_COLUMNS.map((column) => {
            const cards = byColumn(column.id);
            return (
              <section
                key={column.id}
                aria-labelledby={`board-${column.id}`}
                className={`min-w-0 rounded-2xl border border-line bg-surface/40 p-3 ${column.id === step ? "" : "hidden lg:block"}`}
              >
                <h2 id={`board-${column.id}`} className="mb-3 flex items-baseline justify-between px-1 text-xs uppercase tracking-[0.16em] text-muted">
                  {column.label}
                  <span className="font-display text-2xl tabular-nums text-fg">{cards.length}</span>
                </h2>
                {cards.length === 0 ? (
                  <p className="px-1 py-6 text-center text-sm text-muted-2">Rien pour l&apos;instant.</p>
                ) : (
                  <ul className="space-y-3">
                    {cards.map((order) => (
                      <motion.li key={order.id} layout layoutId={order.id} transition={SNAPPY}>
                        <BoardCard
                          order={order}
                          status={statusOf(order)}
                          now={at}
                          busy={Boolean(busy[order.id])}
                          error={errors[order.id] ?? null}
                          onMove={(to) => move(order, to)}
                        />
                      </motion.li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      </LayoutGroup>
    </div>
  );
}
