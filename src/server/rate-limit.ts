import { prisma } from "@/lib/db";

export interface RateRule {
  max: number;
  windowSeconds: number;
}

/**
 * Counts one hit for `key` and says whether it is allowed. The window starts at the first hit
 * and lasts `windowSeconds`. One atomic statement, so simultaneous requests are all counted,
 * and the counter lives in the database, so every server instance shares it.
 */
export async function hitRateLimit(key: string, rule: RateRule, now: Date): Promise<boolean> {
  const expiredBefore = new Date(now.getTime() - rule.windowSeconds * 1000);
  const rows = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "ActionThrottle" ("key", "windowStart", "count")
    VALUES (${key}, ${now}, 1)
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "ActionThrottle"."windowStart" <= ${expiredBefore} THEN 1 ELSE "ActionThrottle"."count" + 1 END,
      "windowStart" = CASE WHEN "ActionThrottle"."windowStart" <= ${expiredBefore} THEN ${now} ELSE "ActionThrottle"."windowStart" END
    RETURNING "count"`;
  return rows[0].count <= rule.max;
}
