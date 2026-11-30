"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { POP } from "@/components/motion/springs";

const EMBER = "255, 90, 31";
const BANNER_MS = 8_000;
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
 * Polls for new orders every 15 s. When one arrives: beep, refresh the page, and catch the eye of the
 * team from across the kitchen (glow on the screen edges, a banner, a pulsing pill until it is touched).
 */
export function NewOrderAlert() {
  const router = useRouter();
  const audio = useRef<AudioContext | null>(null);
  const since = useRef(new Date().toISOString());
  const [soundOn, setSoundOn] = useState(false);
  const [fresh, setFresh] = useState(0);
  /** Bumped at each arrival: replays the edge glow. */
  const [arrival, setArrival] = useState(0);
  const [banner, setBanner] = useState(false);
  const calm = useReducedMotion();

  useEffect(() => {
    if (!banner) return;
    const id = setTimeout(() => setBanner(false), BANNER_MS);
    return () => clearTimeout(id);
  }, [banner, arrival]);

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
        setArrival((n) => n + 1);
        setBanner(true);
        if (audio.current) beep(audio.current);
        router.refresh();
      }
    }, 15_000);
    return () => clearInterval(id);
  }, [router]);

  return (
    <div className="flex items-center gap-3 print:hidden">
      {fresh > 0 ? (
        <motion.button
          type="button"
          onClick={() => {
            setFresh(0);
            setBanner(false);
          }}
          className="rounded-full bg-ember px-3 py-1 text-xs font-bold text-ember-ink"
          animate={calm ? undefined : { scale: [1, 1.08, 1], boxShadow: [`0 0 0 0 rgba(${EMBER}, 0.7)`, `0 0 0 10px rgba(${EMBER}, 0)`, `0 0 0 0 rgba(${EMBER}, 0)`] }}
          transition={{ duration: 1.4, repeat: Infinity, ease: "easeOut" }}
        >
          {plural(fresh)}
        </motion.button>
      ) : null}
      {arrival > 0 ? (
        <motion.div
          key={arrival}
          aria-hidden
          className="pointer-events-none fixed inset-0 z-40"
          initial={{ boxShadow: `inset 0 0 0 0 rgba(${EMBER}, 0)` }}
          animate={{
            boxShadow: [`inset 0 0 0 0 rgba(${EMBER}, 0)`, `inset 0 0 0 8px rgba(${EMBER}, 0.9), inset 0 0 120px rgba(${EMBER}, 0.35)`, `inset 0 0 0 0 rgba(${EMBER}, 0)`],
          }}
          // Three slow pulses (about 1 per second, far from flashing); a single soft one with reduced motion.
          transition={{ duration: calm ? 1.6 : 0.9, repeat: calm ? 0 : 2, ease: "easeInOut" }}
        />
      ) : null}
      <div className="pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center px-4">
        <AnimatePresence>
          {banner && fresh > 0 ? (
            <motion.div
              key="banner"
              role="status"
              className="pointer-events-auto rounded-2xl bg-ember px-6 py-3 font-display text-3xl text-ember-ink shadow-2xl"
              initial={calm ? { opacity: 0 } : { opacity: 0, y: -40, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={calm ? { opacity: 0 } : { opacity: 0, y: -24 }}
              transition={calm ? { duration: 0.2 } : POP}
              onClick={() => setBanner(false)}
            >
              {plural(fresh)}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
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
        className="rounded-full border border-line-2 px-3 py-1 text-xs text-muted-2 transition hover:text-fg aria-pressed:border-ok aria-pressed:text-ok"
      >
        {soundOn ? "Son activé" : "Activer le son"}
      </button>
    </div>
  );
}
