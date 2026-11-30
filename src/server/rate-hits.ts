import { createHmac } from "node:crypto";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";

export type Limit = { key: string; max: number; windowMs: number };

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Keyed hash: counters never hold a phone number, an e-mail or an address in clear. */
export function hashKey(raw: string): string {
  return createHmac("sha256", env.BETTER_AUTH_SECRET).update(raw).digest("hex");
}

/** "+33 6 12 34 56 78", "06.12.34.56.78" and "0612345678" are the same number. */
export function normalizePhone(phone: string): string {
  const digits = phone.replace(/[\s.-]/g, "");
  return digits.startsWith("+33") ? `0${digits.slice(3)}` : digits;
}

/** Limits of an order paid at pickup: 3 per hour per phone and per e-mail, 5 per 15 minutes per address. */
export function orderLimits(o: { phone: string; email: string; ip: string | null }): Limit[] {
  const limits: Limit[] = [
    { key: hashKey(`phone:${normalizePhone(o.phone)}`), max: 3, windowMs: 60 * MINUTE },
    { key: hashKey(`email:${o.email.trim().toLowerCase()}`), max: 3, windowMs: 60 * MINUTE },
  ];
  if (o.ip) limits.push({ key: hashKey(`ip:${o.ip}`), max: 5, windowMs: 15 * MINUTE });
  return limits;
}

/**
 * Takes one hit per limit, atomically: concurrent requests on the same keys wait for each other
 * (advisory locks, taken in a fixed order), so N simultaneous orders cannot all pass.
 * Returns the ids of the hits taken, or null when a key is already full (nothing is taken then).
 */
export async function reserveHits(limits: Limit[], now: Date): Promise<string[] | null> {
  if (limits.length === 0) return [];
  const keys = [...new Set(limits.map((l) => l.key))].sort();
  const ids = await prisma.$transaction(async (tx) => {
    for (const key of keys) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    for (const limit of limits) {
      const count = await tx.rateHit.count({
        where: { key: limit.key, createdAt: { gt: new Date(now.getTime() - limit.windowMs), lte: now } },
      });
      if (count >= limit.max) return null;
    }
    const created = await tx.rateHit.createManyAndReturn({ data: limits.map((l) => ({ key: l.key, createdAt: now })), select: { id: true } });
    return created.map((c) => c.id);
  });
  await purgeOldHits(now);
  return ids;
}

/** Gives back hits taken for an order that was refused or failed afterwards: it does not count. */
export async function releaseHits(ids: string[]): Promise<void> {
  if (ids.length > 0) await prisma.rateHit.deleteMany({ where: { id: { in: ids } } });
}

/**
 * Forgets everything older than a day, including the Better Auth sign-in counters, whose keys
 * hold client addresses in clear. Best effort: a failed purge never blocks an order.
 */
export async function purgeOldHits(now: Date): Promise<void> {
  const dayAgo = now.getTime() - DAY;
  try {
    await prisma.rateHit.deleteMany({ where: { createdAt: { lt: new Date(dayAgo) } } });
    await prisma.rateLimit.deleteMany({ where: { lastRequest: { lt: BigInt(dayAgo) } } });
  } catch (error) {
    console.error("[limites] purge impossible", error);
  }
}
