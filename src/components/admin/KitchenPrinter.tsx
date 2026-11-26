"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { readKitchenPrinting, saveKitchenPrinting } from "@/lib/device-storage";

const POLL_MS = 15_000;
const PRINT_TIMEOUT_MS = 30_000;

// localStorage as a store: the server render and hydration see "off", then the saved value shows up.
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const noSubscribe = () => () => {};

/** Loads a ticket in a hidden same-origin iframe and resolves once it printed, failed to load, or after 30 s. */
function printTicket(id: string): Promise<void> {
  return new Promise((resolve) => {
    const iframe = document.createElement("iframe");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      iframe.remove();
      resolve();
    };
    const timer = setTimeout(finish, PRINT_TIMEOUT_MS);
    iframe.addEventListener("load", () => {
      try {
        iframe.contentWindow?.addEventListener("afterprint", finish);
      } catch {
        // Blocked or error page from another origin: nothing will print, go to the next ticket.
        console.warn(`Ticket ${id}: frame not accessible, skipped`);
        finish();
      }
    });
    iframe.src = `/admin/commandes/${id}/ticket`;
    document.body.appendChild(iframe);
  });
}

// Outside the component: a batch the server handed out always prints to the end, even after
// the switch is turned off or the component unmounts, and a quick off/on never starts a second loop.
let busy = false;

async function pollAndPrint(setPaused: (paused: boolean) => void, refresh: () => void) {
  if (busy) return;
  busy = true;
  try {
    const res = await fetch("/api/admin/print-queue", { method: "POST", cache: "no-store" });
    if (!res.ok) {
      setPaused(true);
      return;
    }
    const { orderIds } = (await res.json()) as { orderIds: string[] };
    setPaused(false);
    // printedAt is already set: show "Ticket sorti" in the orders list right away.
    if (orderIds.length > 0) refresh();
    for (const id of orderIds) await printTicket(id);
  } catch {
    setPaused(true);
  } finally {
    busy = false;
  }
}

/** Kitchen station switch: when on, polls the print queue every 15 s and prints each new ticket without a click. */
export function KitchenPrinter() {
  // The ticket page is loaded in an iframe under this same layout: it must never print on its own.
  const embedded = useSyncExternalStore(noSubscribe, () => window.self !== window.top, () => true);
  const on = useSyncExternalStore(subscribe, readKitchenPrinting, () => false);
  const [paused, setPaused] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (embedded || !on) return;
    const refresh = () => router.refresh();
    void pollAndPrint(setPaused, refresh);
    const timer = setInterval(() => void pollAndPrint(setPaused, refresh), POLL_MS);
    return () => clearInterval(timer);
  }, [embedded, on, router]);

  if (embedded) return null;

  return (
    <div className="hidden items-center gap-3 md:flex print:hidden">
      <button
        type="button"
        aria-pressed={on}
        onClick={() => {
          if (!on && !window.confirm("Cet appareil imprimera chaque nouvelle commande. C'est bien l'ordinateur de la cuisine ?")) return;
          saveKitchenPrinting(!on);
          listeners.forEach((notify) => notify());
          setPaused(false);
        }}
        className={`rounded-full border px-3 py-1 text-xs transition ${
          on && paused
            ? "border-danger text-danger"
            : "border-line-2 text-muted-2 hover:text-fg aria-pressed:border-ok aria-pressed:text-ok"
        }`}
      >
        {on && paused ? "Impression en pause" : "Impression auto"}
      </button>
    </div>
  );
}
