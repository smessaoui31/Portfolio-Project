"use client";

import { motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { POP } from "@/components/motion/springs";

const EMBER = "255, 90, 31";
const plural = (n: number) => `${n} nouvelle${n > 1 ? "s" : ""} commande${n > 1 ? "s" : ""}`;

function beep(context: AudioContext) {
  [0, 0.3].forEach((offset) => {
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.25, context.currentTime + offset);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + offset + 0.2);
    osc.connect(gain).connect(context.destination);
    osc.start(context.currentTime + offset);
    osc.stop(context.currentTime + offset + 0.2);
  });
}

/**
 * Polls for new orders every 15 s. When one arrives: beep, refresh the page, and cover the screen with
 * a big diagonal "Nouvelle commande" that stays until someone touches the screen, so that nobody in
 * the kitchen can miss it.
 */
export function NewOrderAlert() {
  const router = useRouter();
  const audio = useRef<AudioContext | null>(null);
  const since = useRef(new Date().toISOString());
  const [soundOn, setSoundOn] = useState(false);
  /** Orders arrived since the alert was last dismissed. */
  const [fresh, setFresh] = useState(0);

  useEffect(() => {
    const id = setInterval(async () => {
      const res = await fetch(`/api/admin/orders/latest?since=${encodeURIComponent(since.current)}`, { cache: "no-store" });
      // Access lost (signed out, second factor reset): reload the page so the admin guard sends the
      // screen to sign-in or setup, instead of staying silent during service.
      if (res.status === 404) return router.refresh();
      if (!res.ok) return;
      const { count, newest } = (await res.json()) as { count: number; newest: string | null };
      if (count > 0 && newest) {
        since.current = newest;
        setFresh((n) => n + count);
        if (audio.current) beep(audio.current);
        router.refresh();
      }
    }, 15_000);
    return () => clearInterval(id);
  }, [router]);

  return (
    <div className="flex items-center gap-3 print:hidden">
      <button
        type="button"
        aria-pressed={soundOn}
        onClick={() => {
          if (!audio.current) audio.current = new AudioContext();
          if (!soundOn) beep(audio.current);
          setSoundOn((on) => {
            if (on) audio.current = null;
            return !on;
          });
        }}
        className="rounded-full border border-line-2 px-3 py-1 text-xs text-muted-2 transition hover:text-fg aria-pressed:border-ok aria-pressed:text-ok max-md:inline-flex max-md:min-h-11 max-md:min-w-11 max-md:items-center"
      >
        {soundOn ? "Son activé" : "Activer le son"}
      </button>
      {/* Gone at once when touched: no closing animation that could keep it on screen. */}
      {fresh > 0 ? <ArrivalAlert count={fresh} onDismiss={() => setFresh(0)} /> : null}
    </div>
  );
}

/** Full-screen alert: a diagonal band that pops in and pulses until the screen is touched. */
function ArrivalAlert({ count, onDismiss }: { count: number; onDismiss: () => void }) {
  const calm = useReducedMotion();
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    close.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "Enter") onDismiss();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onDismiss]);

  return (
    <motion.div
      role="alertdialog"
      aria-modal="true"
      aria-label={plural(count)}
      onClick={onDismiss}
      className="fixed inset-0 z-50 flex cursor-pointer items-center justify-center overflow-hidden bg-black/70 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      {/* Screen edges glowing, slowly (about once a second, far from flashing); steady with reduced motion. */}
      <motion.div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        animate={
          calm
            ? { boxShadow: `inset 0 0 0 8px rgba(${EMBER}, 0.9)` }
            : { boxShadow: [`inset 0 0 0 0 rgba(${EMBER}, 0.2)`, `inset 0 0 0 14px rgba(${EMBER}, 0.95), inset 0 0 160px rgba(${EMBER}, 0.45)`, `inset 0 0 0 0 rgba(${EMBER}, 0.2)`] }
        }
        transition={calm ? { duration: 0.3 } : { duration: 1.2, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="w-[170vw] bg-ember py-[3vw] text-center text-ember-ink shadow-[0_0_120px_rgba(255,90,31,0.8)]"
        initial={calm ? { opacity: 0, rotate: -12 } : { opacity: 0, scale: 0.2, rotate: -35 }}
        animate={calm ? { opacity: 1, rotate: -12 } : { opacity: 1, scale: 1, rotate: -12 }}
        transition={calm ? { duration: 0.2 } : POP}
      >
        <motion.p
          key={count}
          className={`font-display uppercase leading-none ${count > 1 ? "text-[9vw]" : "text-[11vw]"}`}
          initial={calm ? false : { scale: 1.25 }}
          animate={calm ? undefined : { scale: [1, 1.04, 1] }}
          transition={calm ? undefined : { duration: 1.2, repeat: Infinity, ease: "easeInOut" }}
        >
          {count > 1 ? `${count} nouvelles commandes` : "Nouvelle commande"}
        </motion.p>
        <button
          ref={close}
          type="button"
          className="mt-[1.5vw] text-[1.6vw] font-bold uppercase tracking-[0.3em] text-ember-ink/80 outline-none"
        >
          Touche l&apos;écran pour fermer
        </button>
      </motion.div>
    </motion.div>
  );
}
