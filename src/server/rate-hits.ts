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

/** True when one of the keys already reached its maximum in its window. */
export async function isOverLimit(limits: Limit[], now: Date): Promise<boolean> {
  for (const limit of limits) {
    const count = await prisma.rateHit.count({
      where: { key: limit.key, createdAt: { gt: new Date(now.getTime() - limit.windowMs), lte: now } },
    });
    if (count >= limit.max) return true;
  }
  return false;
}

/**
 * Counts one hit per limit, then forgets everything older than a day, including the
 * Better Auth sign-in counters, whose keys hold client addresses in clear.
 */
export async function recordHits(limits: Limit[], now: Date): Promise<void> {
  if (limits.length > 0) await prisma.rateHit.createMany({ data: limits.map((l) => ({ key: l.key, createdAt: now })) });
  await prisma.rateHit.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - DAY) } } });
  await prisma.rateLimit.deleteMany({ where: { lastRequest: { lt: BigInt(now.getTime() - DAY) } } });
}
