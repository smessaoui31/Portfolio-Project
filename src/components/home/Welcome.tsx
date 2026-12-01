"use client";

import { useEffect, useState } from "react";
import { ovenStatus } from "@/domain/oven";
import type { ServiceWindowLike } from "@/domain/types";
import { greeting } from "@/domain/welcome";
import { OvenSketch } from "./OvenSketch";

/**
 * Top of the home page: the brothers greet you next to their pencil-drawn oven, which follows
 * the real opening hours. Starts from the server's time and re-checks every 30 s, keeping the
 * server/client clock offset, so a page left open goes out at closing time.
 */
export function Welcome({
  firstName,
  hours,
  closures,
  serverNow,
}: {
  firstName: string | null;
  hours: ServiceWindowLike[];
  closures: string[];
  serverNow: Date;
}) {
  const [status, setStatus] = useState(() => ovenStatus({ now: serverNow, hours, closures }));

  useEffect(() => {
    const offset = serverNow.getTime() - Date.now();
    const tick = () => setStatus(ovenStatus({ now: new Date(Date.now() + offset), hours, closures }));
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, [serverNow, hours, closures]);

  return (
    <section aria-labelledby="accueil-titre" className="relative overflow-hidden border-b border-line">
      <div className="relative mx-auto min-h-[19rem] max-w-6xl px-4 pt-6 pb-8 md:grid md:min-h-[24rem] md:items-center md:px-6 md:py-10 lg:min-h-[26rem]">
        {/* Large and melted into the dark: the edges fade out, so the text can sit over it. */}
        <OvenSketch
          lit={status.lit}
          className="pointer-events-none absolute -top-2 -right-[7rem] w-[25rem] [-webkit-mask-image:radial-gradient(ellipse_50%_46%_at_55%_46%,black_45%,transparent_100%)] [mask-image:radial-gradient(ellipse_50%_46%_at_55%_46%,black_45%,transparent_100%)] md:top-1/2 md:right-0 md:w-[32rem] md:-translate-y-1/2 lg:w-[42rem]"
        />
        <div className="relative z-10 md:max-w-[58%]">
          <p className="inline-flex items-center gap-2 rounded-full border border-line-2 bg-bg/80 px-3 py-1.5 text-xs text-muted-2">
            <span
              aria-hidden="true"
              className={`size-2 shrink-0 rounded-full ${status.lit ? "bg-ember shadow-[0_0_10px_var(--ember)]" : "bg-line-2"}`}
            />
            {status.label}
          </p>
          <h1 id="accueil-titre" className="font-display mt-4 max-w-[13rem] text-[2.9rem] md:max-w-xl md:text-6xl lg:text-7xl">
            {greeting(firstName)}
          </h1>
        </div>
      </div>
    </section>
  );
}
