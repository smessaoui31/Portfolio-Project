import { prisma } from "@/lib/db";
import { addDaysToKey, atParisTime, parisDateKey } from "@/lib/time";

/**
 * Reserves today's received orders that have not been printed yet and returns their ids,
 * lowest number first. A single UPDATE ... RETURNING, so concurrent claims never share a row.
 */
export async function claimPrintJobs(now: Date): Promise<string[]> {
  const today = parisDateKey(now);
  const from = atParisTime(today, "00:00");
  const to = atParisTime(addDaysToKey(today, 1), "00:00");
  const claimed = await prisma.order.updateManyAndReturn({
    where: { status: "RECEIVED", printedAt: null, slotAt: { gte: from, lt: to } },
    data: { printedAt: now },
    select: { id: true, number: true },
  });
  return claimed.sort((a, b) => a.number - b.number).map((o) => o.id);
}
