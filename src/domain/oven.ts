import { addDaysToKey, atParisTime, parisDateKey, parisWeekday } from "@/lib/time";
import type { ServiceWindowLike } from "./types";

export interface OvenStatus {
  lit: boolean;
  label: string;
}

const WEEKDAYS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

/** "18:00" -> "18 h", "12:30" -> "12 h 30". */
function hour(hhmm: string): string {
  const [h, m] = hhmm.split(":");
  return m === "00" ? `${Number(h)} h` : `${Number(h)} h ${m}`;
}

const windowsOf = (hours: ServiceWindowLike[], day: string) => {
  const weekday = parisWeekday(atParisTime(day, "12:00"));
  return hours.filter((w) => w.weekday === weekday).sort((a, b) => a.opensAt.localeCompare(b.opensAt));
};

/**
 * The real state of the oven for the home page, from the opening hours and the exceptional
 * closures (Paris time). A service runs from `opensAt` included to `closesAt` excluded.
 */
export function ovenStatus({ now, hours, closures }: { now: Date; hours: ServiceWindowLike[]; closures: string[] }): OvenStatus {
  const today = parisDateKey(now);
  const closedToday = closures.includes(today);

  if (!closedToday) {
    const windows = windowsOf(hours, today);
    const t = now.getTime();
    const current = windows.find((w) => atParisTime(today, w.opensAt).getTime() <= t && t < atParisTime(today, w.closesAt).getTime());
    if (current) return { lit: true, label: `Le four est allumé · jusqu'à ${hour(current.closesAt)}` };

    const later = windows.find((w) => atParisTime(today, w.opensAt).getTime() > t);
    if (later) {
      const servedToday = windows.some((w) => atParisTime(today, w.closesAt).getTime() <= t);
      return {
        lit: false,
        label: servedToday ? `Le four se repose · on rallume à ${hour(later.opensAt)}` : `On allume le four à ${hour(later.opensAt)}`,
      };
    }
  }

  const prefix = closedToday ? "Fermé aujourd'hui" : "Four éteint";
  for (let offset = 1; offset <= 7; offset++) {
    const day = addDaysToKey(today, offset);
    if (closures.includes(day)) continue;
    const first = windowsOf(hours, day)[0];
    if (!first) continue;
    const when = offset === 1 ? "demain" : WEEKDAYS[parisWeekday(atParisTime(day, "12:00")) - 1];
    return { lit: false, label: `${prefix} · on rallume ${when} à ${hour(first.opensAt)}` };
  }
  return { lit: false, label: closedToday ? prefix : "Four éteint pour le moment" };
}
