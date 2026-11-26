"use client";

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

/** Loads a ticket in a hidden same-origin iframe and resolves once it printed (or after 30 s). */
function printTicket(id: string, track: (cancel: () => void) => () => void): Promise<void> {
  return new Promise((resolve) => {
    const iframe = document.createElement("iframe");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      untrack();
      iframe.remove();
      resolve();
    };
    const timer = setTimeout(finish, PRINT_TIMEOUT_MS);
    const untrack = track(finish);
    iframe.addEventListener("load", () => iframe.contentWindow?.addEventListener("afterprint", finish));
    iframe.src = `/admin/commandes/${id}/ticket`;
    document.body.appendChild(iframe);
  });
}

/** Kitchen station switch: when on, polls the print queue every 15 s and prints each new ticket without a click. */
export function KitchenPrinter() {
  // The ticket page is loaded in an iframe under this same layout: it must never print on its own.
  const embedded = useSyncExternalStore(noSubscribe, () => window.self !== window.top, () => true);
  const on = useSyncExternalStore(subscribe, readKitchenPrinting, () => false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (embedded || !on) return;
    let stopped = false;
    let busy = false;
    const pending = new Set<() => void>();
    const track = (cancel: () => void) => {
      pending.add(cancel);
      return () => pending.delete(cancel);
    };

    async function tick() {
      if (busy) return;
      busy = true;
      try {
        const res = await fetch("/api/admin/print-queue", { method: "POST", cache: "no-store" });
        if (stopped) return;
        if (!res.ok) {
          setPaused(true);
          return;
        }
        const { orderIds } = (await res.json()) as { orderIds: string[] };
        if (stopped) return;
        setPaused(false);
        for (const id of orderIds) {
          if (stopped) break;
          await printTicket(id, track);
        }
      } catch {
        if (!stopped) setPaused(true);
      } finally {
        busy = false;
      }
    }

    void tick();
    const timer = setInterval(tick, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
      [...pending].forEach((cancel) => cancel());
    };
  }, [embedded, on]);

  if (embedded) return null;

  return (
    <div className="flex items-center gap-3 print:hidden">
      <button
        type="button"
        aria-pressed={on}
        onClick={() => {
          saveKitchenPrinting(!on);
          listeners.forEach((notify) => notify());
          setPaused(false);
        }}
        className="rounded-full border border-line-2 px-3 py-1 text-xs text-muted-2 transition hover:text-fg aria-pressed:border-ok aria-pressed:text-ok"
      >
        {on && paused ? "Impression en pause" : "Impression auto"}
      </button>
    </div>
  );
}
